/**
 * U12 Step 10 (BR-108.5): the export lists every observation gap that overlaps the exported range,
 * as CSV comment lines and as JSON `coverage.observationGaps`. Real SQLite (':memory:'), real service.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { SqliteHistoryRepository } from '../src/history/SqliteHistoryRepository.js';
import { ExportService, validateFilter } from '../src/export/ExportService.js';
import { observationGapsAsCsvComments, observationGapsAsJson } from '../src/export/serialisers.js';
import type { ObservationGapRecord } from '../src/history/types.js';

function collector(): { stream: Writable; text: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return { stream, text: () => chunks.join('') };
}

const DAY = (d: number, h = 12): string => `2026-08-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;

/** Four gaps around an export range of 10–12 August: before, overlapping its start, inside, and still open. */
function seeded(): SqliteHistoryRepository {
  const repo = new SqliteHistoryRepository(':memory:');
  const gap = (start: string, end: string | null, causes: ObservationGapRecord['causes'], extra: Partial<{ reason: string; until: string; inferred: boolean }> = {}) => {
    const id = repo.openObservationGap({ startedAt: start, causes, spotifyReason: extra.reason ?? null, spotifyUntil: extra.until ?? null });
    if (end !== null) repo.closeObservationGap(id, end, extra.inferred ?? false);
  };
  gap(DAY(1), DAY(2), ['errors']); // outside: ends before the range
  gap(DAY(9), DAY(10, 13), ['paused']); // overlaps the range's start
  gap(DAY(11), DAY(11, 14), ['errors', 'spotify-wait'], { reason: 'Quota\nexceeded', until: DAY(11, 18), inferred: true }); // inside
  gap(DAY(20), null, ['unreadable-state']); // outside: starts after the range, still open
  return repo;
}

const RANGE = validateFilter({ since: DAY(10, 0), until: DAY(12, 23) });

describe('export: observation gaps (BR-108.5)', () => {
  it('CSV lists the gaps overlapping the range, not those outside it', async () => {
    const repo = seeded();
    const { stream, text } = collector();
    await new ExportService(repo).writeTo(stream, { format: 'csv', filter: RANGE });
    const lines = text().split('\n');
    const gapLines = lines.filter((l) => l.startsWith('# observation_gap: '));

    assert.ok(lines.includes('# observation_gaps: 2'));
    assert.deepEqual(gapLines, [
      `# observation_gap: ${DAY(9)} to ${DAY(10, 13)} causes=paused`,
      `# observation_gap: ${DAY(11)} to ${DAY(11, 14)} causes=errors+spotify-wait end_inferred=true spotify_until=${DAY(11, 18)} spotify_reason="Quota exceeded"`,
    ]);
    // The gap comments sit above the header, so the data rows are unchanged.
    assert.ok(lines.indexOf('# observation_gaps: 2') < lines.findIndex((l) => l.startsWith('id,')));
    repo.close();
  });

  it('JSON carries coverage.observationGaps for the same gaps', async () => {
    const repo = seeded();
    const { stream, text } = collector();
    await new ExportService(repo).writeTo(stream, { format: 'json', filter: RANGE });
    const parsed = JSON.parse(text()) as { coverage: { totalPlays: number; observationGaps: Record<string, unknown>[] } };

    assert.equal(parsed.coverage.totalPlays, 0, 'the existing coverage fields stay');
    assert.deepEqual(parsed.coverage.observationGaps, [
      { started_at: DAY(9), ended_at: DAY(10, 13), end_inferred: false, causes: ['paused'], spotify_reason: null, spotify_until: null },
      { started_at: DAY(11), ended_at: DAY(11, 14), end_inferred: true, causes: ['errors', 'spotify-wait'], spotify_reason: 'Quota\nexceeded', spotify_until: DAY(11, 18) },
    ]);
    repo.close();
  });

  it('an open gap overlaps any range reaching past its start; an unfiltered export lists every gap', async () => {
    const repo = seeded();
    const late = collector();
    await new ExportService(repo).writeTo(late.stream, { format: 'csv', filter: validateFilter({ since: DAY(25) }) });
    assert.match(late.text(), /# observation_gaps: 1\n# observation_gap: \S+ to ongoing causes=unreadable-state\n/);

    const all = collector();
    await new ExportService(repo).writeTo(all.stream, { format: 'json' });
    const parsed = JSON.parse(all.text()) as { coverage: { observationGaps: unknown[] } };
    assert.equal(parsed.coverage.observationGaps.length, 4);
    repo.close();
  });

  it('no gaps: a zero count, and an empty JSON list rather than a missing field', async () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const csv = collector();
    await new ExportService(repo).writeTo(csv.stream, { format: 'csv' });
    assert.match(csv.text(), /\n# observation_gaps: 0\nid,/);
    const json = collector();
    await new ExportService(repo).writeTo(json.stream, { format: 'json' });
    assert.deepEqual((JSON.parse(json.text()) as { coverage: { observationGaps: unknown[] } }).coverage.observationGaps, []);
    repo.close();
  });

  it("Spotify's reason can never end a comment line (control characters become spaces)", () => {
    const text = observationGapsAsCsvComments([
      { id: 1, startedAt: DAY(1), endedAt: null, endInferred: false, causes: ['spotify-wait'], spotifyReason: 'a\r\nid,injected\u0000b', spotifyUntil: `x\n${DAY(2)}` },
    ]);
    const lines = text.split('\n');
    assert.equal(lines.length, 2);
    for (const line of lines) assert.ok(line.startsWith('#'));
    assert.match(lines[1]!, /spotify_reason="a  id,injected b"/);
    assert.equal(observationGapsAsJson([]).length, 0);
  });
});
