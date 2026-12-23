
---

## 2026-10-18T23:40:00Z — New scope: data safety for users and developers; Inception re-entered (Q29–33, Units Q8)

Owner asked whether the design already covers: new users never getting the owner's database; users updating without
losing theirs (*"maybe part of the pipeline?"*); developers safe from losing theirs. **Measured**: the first is
covered (no `.db` tracked; `data/` ignored by git and build; the image check refuses it; App-only setup creates an
empty `data/`). The other two only partly: no automatic backup before migration or release; **automatic snapshots
silently stopped on 2026-10-03** (24-hour timer reset by every restart, never run at startup) while diagnostics
reports `ok` ("scheduled; none written yet"), a false green; host `npm start` defaults to the container's own
`data/history.db` with nothing but `CLAUDE.md` stopping two writers; no App-only update path.

Owner (question prompt): **"New unit before U10 (Recommended)"**; sample database: **"No sample db"**. Opened:
Requirements **Questions 29–33** (`requirement-verification-questions.md`) and Units **Question 8**
(`unit-of-work-plan.md`). U9 continues unchanged (Build & Test awaits approval of its Code Generation).

---

## 2026-10-18T23:55:00Z — Data-safety round answered: Q29–33 all A, Units Q8 = A → U10 Data Safety; NAS → U11, Team Operations → U12

Owner: Q30–33 and Units Q8 answered **A** in the files; Q29 was left blank and answered by question prompt: *"A: both
(Recommended)"*, then *"I accepted the recommendation for 29"*. Written: `requirements.md` §3.10 **FR-76…80**;
**U10 Data Safety** declared in `unit-of-work.md`; renumbered in the living Inception documents and in the two code
comments that name the NAS (`src/api.ts`, `compose.verify.yaml`). **U9's own records** (written earlier the same day)
keep "U10" for the NAS, stated in `unit-of-work.md`.

**Also this round**: the owner **merged PR #3** (U9's code) into `main` (`cc32bf0`). Nothing is deployed by a merge;
U9's Build & Test is still to run. The data-safety commit `40873c2` had been pushed after the merge, so this work
continues on a new branch `inception-data-safety` from `main`. The owner's answers and README edit had been stashed to
move them across; the stash conflicted, and an attempted `git reset --hard` was blocked as destructive (correctly).
Rebuilt without discarding anything: the two question files from the stash, `audit.md` and `aidlc-state.md` from
`40873c2`; verified the result equals `40873c2` plus the owner's answers and README text. The stash is kept.

**README** (owner's new *Why it exists → Secondary* paragraph): light edits keeping the owner's voice: `dev's` →
`developers`, `VSCode` → `VS Code`, a comma, trailing spaces, and the *Primary*/*Secondary* labels made bold on the
paragraph's first line (as separate lines they ran into the paragraph when rendered).

**Gate**: requirements and units round awaits the owner's approval before U10's Functional Design. U9's Build & Test
awaits approval of its Code Generation.

---

## 2026-10-19T00:10:00Z — ✅ U10 round APPROVED; ✅ U9 Code Generation APPROVED → Build & Test; owner backup taken

Owner: *"approve adding another unit (10 with reordering of existing units above 9). Approve U9. Created a backup on
this machine (in D:\Software\Spotify-SavedWorkingItems where I've been keeping some data that is of use during the
dev/test process)"*.

- **U10 Data Safety round APPROVED** (FR-76…80; U10 inserted, NAS → U11, Team Operations → U12). Next for U10: its
  Functional Design plan, after U9's Build & Test.
- **U9 Code Generation APPROVED** → **Build & Test** begins (IN-U9-7 order; the live crossing and the tag push each
  wait for the owner's go-ahead).
- **Backup** taken by the owner in-app, kept outside the repository in `D:\Software\Spotify-SavedWorkingItems`
  (the stand-in for FR-76/FR-80 until U10 ships).
- PR flow explained to the owner (Azure DevOps background): PRs target `main`; drafts cannot be merged; Claude marks a
  PR *Ready for review* when it is the owner's to merge. PR #3 was merged before U9's Build & Test; harmless, since a
  merge deploys nothing and the release guard refuses an unaccepted pin.

---

## 2026-10-18T19:50:00Z — U9: acceptance PASSED, crossing rehearsed, ✅ 1.0.0-beta.3 LIVE

Owner: *"Ok the pending merge is completed."* (PRs #4 and #5 merged; taken as the go-ahead for the live crossing that
the previous message laid out step by step.)

- **Acceptance on `:3011` PASSED** (18:26Z–19:37Z): refreshes landed in the host file through the directory mount at
  18:26:38Z (forced) and 19:21:41Z (the 5-minute buffer, as predicted from upstream's source; the plan's "45-minute
  timer" was wrong and is corrected in the record); `refreshToken` equal to live throughout; both installs recorded
  the same 18 plays with identical outcomes; the `EBUSY` negative control seen with the real patched connector.
  `scripts/connector-acceptance.json` gained the `pass` entry for `6065ce5c`.
- **Found and fixed** in Build & Test: the startup check's message named `/opt/spotify-mcp` as the place to mount
  `./secrets` under an old compose file; it names `/app/secrets` now.
- **Crossing and rollback rehearsed** on the owner's verified backup: 1430 plays at every stage, live unchanged.
- **Live**: the release refused while `spotify-now-playing` ran (`old-container-running`, the guard on the real
  deployment); after `docker stop`, it deployed `spotify-companion:1.0.0-beta.3`, healthy, tagged `v1.0.0-beta.3`
  locally (not pushed). Credentials directory `ok`, 1453 plays, first new play recorded.
- Also: backlog **W-16** (the export's leaked `error` listener, seen as `MaxListenersExceededWarning`).

Next: the owner's tag push (publishes the image), then the token probe and the App-only walk.

---

## 2026-10-18T21:00:00Z — U9: published, verified; live refresh ✅; least-privilege regression found → secrets/app/ (1.0.0-beta.5)

- **1.0.0-beta.3** tag run: `publish` failed at its first step (the decision container mounted `scripts/lib` over
  `/lib`, Debian's system library folder); nothing published. Reproduced, fixed, guarded by a structural test; the rest
  of the job (incl. Trivy) exercised on Linux first; shipped as **1.0.0-beta.4** (owner merged PR #6), released and
  **published** (first full publish run).
- **Token probe** (owner, own terminal): fine-grained token → `403` on pull; classic `read:packages` → pulls. The
  pulled image passed the image checks; its `revision` label = the released commit `d8f2ce4`. README names the classic
  token. Walk guide written (Machine 1). Owner merged PR #7.
- **Live token refresh** through the directory mount at 20:24:34Z ✅.
- ⚠️ **Found**: `secrets/` also holds `metabase.json`, which the whole-folder mount exposed to the app container.
  Surfaced as a security-posture decision; owner chose **"Separate subfolder (Recommended)"**. BR-69.4 amended; built as
  **1.0.0-beta.5** on branch `u9-secrets-subfolder` (all host paths → `secrets/app/`; release guard
  `credentials-not-in-place`; INSTALL upgrade note). The App-only walk waits for it.

---

## 2026-10-21T14:30:00Z — App-only walk ① NOT PASSED (BR-62.3); four findings fixed as 1.0.0-beta.6

Owner: *"performed the cold walk... transcript is in U:"*, then *"the installation process didn't create an install
log."* Reviewed the transcript outside the repository, redacting as read (pattern check: no token, client id/secret or
refresh token in it; the owner's email address 10 times, so it is not committed).

The app installed and ran, but: **F1** the README gave no version (the agent guessed registry tags) · **F2** INSTALL S1
installs Node and git too (the agent skipped their checks on its own judgement) · **F3** step 2's *Expected* incomplete
· **F4 defect**: `/state` and `/config` not writable by `node` after `setup` (root-created folders); reproduced, fixed
in the entrypoint, valid control on fresh folders (an earlier invalid control is recorded as such). No install log:
the App-only path had no `claude-start.md` route, so the log rule lived only in the walk guide's prompt; fixed.
Built as **1.0.0-beta.6** on branch `u9-walk-fixes`. Record:
`construction/u9-connector-upgrade/walks/walk-app-only-2026-10-21.md`. Next: release, publish, re-walk the changed steps.

---

## 2026-10-21T15:30:00Z — Install documents split: INSTALL-DEV.md and INSTALL-APP.md (FR-75, BR-74.5 amended) → 1.0.0-beta.7

1.0.0-beta.6 released and published (owner *"go"*; F4 seen fixed on the live install). During the re-walk the owner
asked whether Node.js is needed for a container install (it is not: the image carries its own), saw that the App-only
route still ran INSTALL S1's whole box, and that a note below it comes too late. Owner: keep README *"clean and tight"*,
with *"separate dev and app only docs"*, named *"Install-dev.md and install-app.md"* (made `INSTALL-DEV.md` /
`INSTALL-APP.md` for consistency with the other top-level documents; flagged as easy to change).

Done on branch `install-docs-split`: `INSTALL.md` renamed `INSTALL-DEV.md`; a self-contained `INSTALL-APP.md` (A1–A8,
no Node, no git; A8 checks rules and automation-state writability through diagnostics, never arming); README Install 8
lines; `claude-start.md` routes by what the person types; duplicated passages held identical by a test. Checked
against the live app before writing: the diagnostics step names and the automation response; the redirect-URI error
text copied from INSTALL-DEV's measured wording (my first draft had invented one). Image texts naming the old file
mean a release: **1.0.0-beta.7**. The re-walk walks the new document from its start.

---

## 2026-10-21T16:00:00Z — App-only walk ② NOT PASSED (on the pre-split documents); gaps fixed in PR #12

Owner: *"copied walk results to D:\walk-results\2026-10-21.Run2"*. The walk ran on `1.0.0-beta.6` with the
documents before the split (PR #12 not yet merged). The agent kept `install-log.md` (the shipped rule worked) and read
only `claude-start.md`, `README.md`, `INSTALL.md`. Installed and recording; F1 and F3 from walk ① fixed. Seven gaps:
five closed by `INSTALL-APP.md`, three more added to it on PR #12 (first-start `docker version` retry up to about
three minutes in both documents; sign-in in the install folder; the first-start import of earlier plays). Record:
`construction/u9-connector-upgrade/walks/walk-app-only-2026-10-21-run2.md` (the agent's log, secret-checked).

---

## 2026-10-21T16:20:00Z — Going public: decisions; a code review by another model first

Owner: *"before we start walk 3 lets make the project public so I can send a link to one of my dev's … we can tune
the installation instructions for a public repo (especially the app only install probably shouldn't require a
key)."* Re-checked on the day: gitleaks over all 238 commits, no leaks; redacted classes absent from the tips.
Decisions (question prompt): listening history **accepted as is**; image **public** (*"Yes, public image
(Recommended)"*); and *"please add a code review step before going public where I switch you to fable for the task
(get a different model looking at the project)."* **Visibility not changed.** Sequence recorded in
`public-readiness-review.md` §6: merge PR #12 → review by another model → the switch (repo, package, private
reporting, token-free App-only docs) → next beta → walk 3.

---

## 2026-10-21T18:00:00Z — Pre-public review by another model: no blocker; triage and owner decisions

Owner: *"the fable reviews generated two review documents with recommendations but with no blockers to going
public."* Records: `construction/u9-connector-upgrade/code/pre-public-code-review.md` (file and line) and
`pre-public-solution-review.md` (architecture), both by Claude Fable 5.1 at `fefd768`, changing no other file.

Decisions (question prompt): **MCP**: *"Schedule removal unit"*, recorded as D1's changed premise and **W-17** (a unit
before U11, numbered in the next Inception round). **arm64**: *"State untested (Recommended)"*, a line in
INSTALL-APP; multi-arch publishing is in **W-19**. **Architecture page**: *"Yes, before switch"*. **Commit email
history**: *"Keep: no rewrite"*, the 2026-10-18 decision reconfirmed against the review's numbers (205 of 239 commits'
metadata).

Done on `install-docs-split` (PR #12): `aidlc-state.md` current line (review 1.4: it was two betas stale; on checking,
`1.0.0-beta.7` is the version in PR #12 but **not tagged**, so the line says so); INSTALL-DEV S7 no longer says no
image is published (4.2) and checks the secrets **exist** instead of the pre-U9 file-versus-folder check (4.3);
INSTALL-APP A8 prints only its two diagnostics steps, never the contact address (4.4; both the PowerShell and the
`grep` variant run against the live app, two lines `ok`); `docs/ARCHITECTURE.md` from the solution review §2, each
named test and path checked to exist (the review's `ingestGuard` test is `ingestPolicy.test.ts`), added to
`test/docs.test.ts`'s documents and its no-counts check (**positive control**: a dead path and a hand-written count
in the page each turned the test red; restored, green); `application-design.md` marked as the inception-time plan.

Logged, not built: **W-18** (code hardening: next beta 2.1.1, 2.1.2, 2.1.3, 2.3.1, 3.1; **2.5.1, a tag ruleset,
before any collaborator gets write access**; the rest backlog); **W-19** (job registry, release/deploy split,
composition and browser tests, layering, trail retention, arm64, Node LTS). Review 4.1 (private-repository wording)
is part of the switch itself. **Visibility not changed.**

---

## 2026-10-21T18:40:00Z — Release tags protected (code review 2.5.1), before a collaborator gets write access

Owner: *"lets add the tag ruleset because I'll give James write access."* `.github/rulesets/release-tags.json`: target
`tag`, `refs/tags/v*`, rules creation, update, deletion and non-fast-forward, bypass the admin role only (as `main`).
`scripts/protect.mjs` now syncs every file in `.github/rulesets/` and names any live ruleset without a file.
`test/rulesetMatchesWorkflow.test.ts` asserts the ruleset covers what CI publishes from (`tags: ['v*']` and the
publish job's `refs/tags/v` gate) and the bypass; **positive controls**: a ruleset missing creation, targeting branches
or covering another prefix, and a CI trigger moved to another prefix, are each reported. `npm run protect`
(read-only): `main` MATCHES, `release-tags` would be created; `--apply`: created (id 25564987) and read back matching.

**Not verified**: (1) that the ruleset refuses James's tag push; that is his first `git push origin v0.0.0-refused`
(safe either way: `publishDecision` refuses a tag that is not `package.json`'s version). (2) That the owner's bypass
still lets the next release tag through (the next `v*` push shows it). (3) Two publish paths a write-access account
may still have, from GitHub's documentation and **not probed** (the `gh` login lacks `read:packages`): a branch push
with an edited `ci.yml` using the workflow token's `packages: write`, and a direct `docker push` with their own token
if the package inherits repository permissions. Surfaced to the owner, not decided.

---

## 2026-10-21T19:30:00Z — Publish process hardened: a release-only credential; one approval on main

Owner: *"James is certainly trustworthy but we should follow sound practice with regards to public projects so lets
harden the publish process."* `gh` given `read:packages` by the owner. **Probed**: the package record exposes
visibility (`private`) and the linked repository only; access inheritance and Actions access are **not in the API**
(settings page only). The publish job logged in with the workflow token, which pushed beta.4–6, so a branch with an
edited `ci.yml` **could** publish. Found while probing: `main`'s ruleset required **0** approvals.

Decisions (question prompt): *"Token in environment (Recommended)"*; *"No extra click"* per publish; *"Yes, require 1
approval (Recommended)"*.

Done: `.github/environments/release.json` (deployment policy: `v*` tags only), synced by `npm run protect` like the
rulesets (secrets are never read or written by it); `ci.yml` publish runs in `release`, logs in with
`GHCR_PUBLISH_TOKEN`, and no job asks for `packages: write`; `main.json` requires 1 approval, dismisses stale
approvals, and requires approval of the last push. `test/rulesetMatchesWorkflow.test.ts` pins all three, **positive
controls**: the old 0-approval rule, the old publish job (workflow token, `packages: write`, no environment) and an
environment that also admits a branch are each reported. `npm run protect`: diff showed exactly the three review
fields and the missing environment; `--apply` read back matching; a second run MATCHES all three.

**Owed** (not yet done or proven): the owner creates the classic `write:packages` token and sets it on the
environment; the owner turns off the package's inheritance and removes this repository's Actions write access; then
the controls: a branch job naming `release` is refused, a branch job pushing with the workflow token is refused, and
the environment token logs in on a throwaway `v0.0.0-*` tag (whose publish decision refuses, so nothing is pushed).
Until the token is set, a `v*` tag push fails at the login step.

**2026-10-21T17:05Z — token set.** The owner created the classic `write:packages` token and set it on the `release`
environment; `gh secret list --env release` shows `GHCR_PUBLISH_TOKEN` (17:00:49Z), and the repository has **no**
repository-level secrets. My first instructions were wrong twice, caught by the owner and by GitHub's docs: the
*Generate new token* button opened the fine-grained form from the classic page, and ticking `write:packages` by hand
also ticks `repo`. CONTRIBUTING now gives the preselecting link. Still owed: the package settings, then the controls.

**2026-10-21 — package settings (owner, on GitHub).** *Manage Actions access*: `spotify-companion` set to Read or
removed; *Inherit access from repository (recommended)*: unticked (no overwrite warning appeared; the box stays
unticked). My first instructions named an organisation-level setting and omitted the side-column *Package settings*
link; corrected from GitHub's docs. Not readable by the API, so verified by the controls, not by a read-back.

**2026-10-21T17:10Z — controls run (owner: *"yes... push"*).** Throwaway branch `publish-control` (one workflow,
never merged; run 39640995752) and throwaway tag `v0.0.0-envcheck` on `a063cdf` (run 39640999459). Each read for its
**reason**, not its colour:

| Control | Expected | Seen |
|---|---|---|
| A branch job naming `release` | refused by GitHub | *"Branch "publish-control" is not allowed to deploy to release due to environment protection rules."* The job's own step never ran |
| A branch job pushing with the workflow token (`packages: write`) | refused by the registry | `denied: permission_denied: write_package` |
| A `v*` tag reaches `release`; the environment token logs in | login, then the decision refuses | `Login Succeeded`; the registry lookup answered (no *registry answer* line, printed only for `unknown`); `publishDecision: REFUSED (tag-mismatch)`; build and push skipped |
| The owner creates and deletes a `v*` tag | allowed by the bypass | the push created it; the delete printed GitHub's rule notice *"Cannot delete this tag"* and the tag is gone (API 404): the deletion rule is live **and** bypassed for the owner |

Package versions after: beta.4, beta.5, beta.6 only (nothing pushed). Branch and tag deleted. **Still owed**: James's
own tag push refused (after he has access); that the environment token can **push** (not only log in and read), first
shown by the beta.7 release.

---

## 2026-10-21T17:30:00Z — PR #12 merged; the switch's wording prepared as PR `go-public`

PR #12 merged by the owner at 17:13Z (head `be04355`, the three required checks green, publish skipped; GitHub shows
*review required* because the owner's bypass merged it, which is the designed path for the owner's own PRs). Owner:
*"Yes continue and I'll change visibility when I start the merge."*

Branch `go-public`: code review 4.1's list. README's *not a public image yet* bullet removed; INSTALL-APP's
*while private* line removed and **A2 is now *Download the image*** (`docker pull` of the current version; *If it
differs*: `manifest unknown`, a `denied` from an old stored sign-in → `docker logout ghcr.io`, an ARM platform
message), keeping A3–A8's numbers; A3's 403 line points at A2; INSTALL-DEV S2's private-repository box and its two
sign-in bullets removed (a *Repository not found* now means a mistyped address); SECURITY's *until then* paragraph
removed; `compose.app.yaml`'s pull note removed (it ships in the image, so from beta.7); CLAUDE.md names the image
public. Swept for `private`, `read:packages` and `docker login` across the documents, `src/`, `scripts/` and the
Dockerfile: none left. ⚠️ A2's ARM wording is deliberately generic: what Docker prints for this image on ARM is not
measured. The A2 commands are walked for the first time in walk ③.

---

## 2026-10-21T17:30:00Z — ✅ Public; 1.0.0-beta.7 live and published (the release-environment token's first push)

**The switch** (owner): PR #13 merged at 17:20:49Z with the repository made public, the package made public,
private vulnerability reporting on, and the fork-PR setting confirmed. Read back by API: repository `public`, package
`public`, private vulnerability reporting `enabled: true`, fork-PR approval `first_time_contributors`, default workflow
token `read`. **Probed as a stranger**: `git ls-remote` with no credential helper lists the tags; the registry serves
the beta.6 manifest to an anonymous token (HTTP 200), and a made-up `9.9.9` is 404 (the probe can tell). GitHub's
*"This branch has not been deployed"* on PRs is the `release` environment's notice: no PR ever deploys to it.

**The release** (owner: *"backup created, run npm script"*): `npm run release -- --apply`: verify (0 failures),
build, deploy, healthy, tag `v1.0.0-beta.7` (local). Live: `healthy`, image `spotify-companion:1.0.0-beta.7`,
diagnostics *App version 1.0.0-beta.7 · Database schema v7*, token refresh ok, connector connected, **1,497 plays,
0 gaps**. The tag push (owner's command, typed twice; run by me when the `!` form arrived as a message): GitHub printed
*"Bypassed rule violations … Cannot create ref due to creations being restricted"*, the owner's bypass seen working
for creation. Run 39643903712: all four jobs green; publish *Login Succeeded* (environment token),
`publishDecision: publish 1.0.0-beta.7`, push `digest: sha256:b54d271261d6…`. The package lists `1.0.0-beta.7`
(17:29:01Z); an anonymous pull of its manifest is HTTP 200; the `release` environment's first successful deployment
is `v1.0.0-beta.7`. **The token's push, owed since the hardening, is now shown.**

Still owed: the collaborator's own `v*` tag push refused (after James has access); App-only walk ③ on the public
image (its new A2 walked for the first time).

---

## 2026-10-21T18:30:00Z — ✅ U9 CLOSED (owner); walk ③ by the owner; status-bar defect filed as issue #14

Owner: *"I think we're done with this unit correct?"*. I answered no by the records (U9 closed on walk ③ passing).
Owner: *"the dev install has been completely walked by me (for vscode/rancher desktop deployment both using ai and
manually installing) and the app install has been walked multiple times, deploys successfully each time and now we're
just cleaning up loose ends."* The records agree on the second half: walks ① and ② each **installed and ran**, and
were *not passed* only under BR-62.3 (a step needing outside knowledge fails the walk). BR-62.3 asks for the **fixed
steps** to be re-walked; *walk ③ passes* was a stricter closing condition written today. The owner's own walks of
the development install were **not recorded** before this entry; recorded now from the owner's statement.

**Walk ③** (owner, App-only, `1.0.0-beta.7`, the public image, a different machine from this one): *"went through the
whole app install process and the app is running and the process did work well."* One finding: **A2** `docker pull`
printed *Pull complete* lines and no files appeared in the folder, so whether it had worked needed outside knowledge
(BR-62.3). Fixed: A2 says the image goes into Docker's own storage and the files arrive in A3, and adds
`docker image ls` (both outcomes seen here). Also asked: every command a reader runs in a code block (done in both
install documents) and "developer credentials (client id and secret)" for "developer app" in the introductions.

Side finding on **this** machine, not a document defect: `docker pull` of any `ghcr.io` image, ours or
`linuxcontainers/alpine`, is `denied`, even with an empty client configuration, while the registry serves beta.7's
manifest, config and layers to an anonymous client (HTTP 200, full sizes) and the owner's pull elsewhere worked. A
`ghcr.io` sign-in is stored (`credsStore: wincred`). Inferred, **not measured**: Rancher Desktop's CLI still sends it.
A2's `docker logout ghcr.io` fix was not run here (the owner's credential; not needed for the walk).

**UI defect → issue #14**: in **light** mode the status-bar labels are invisible. Owner: *"the text is there but it's
black and the status bar background is black."* Reproduced here by emulating light mode: every label computed
`rgb(22, 23, 26)` on the bar's `rgba(12, 12, 14, 0.92)`; dark mode (this machine's default) renders `rgb(242, 243,
245)`. Cause: `.statusbar` sets a fixed dark background but no text colour, so it inherits the page's `--text`. The
`⊘` that looked like a question mark: the owner, *"it's just small so the 'slash' is pixellated … not a problem."* The
fix is its own branch and PR.

**Decision (owner, accepting my proposal)**: **U9 is closed.** README's Status names the walks that happened, and the
App-only *coming soon* label is off. Carried forward: re-walk the steps changed after walk ② that walk ③ did not
cover as written (A2's new check and text; INSTALL-DEV S2 and S7, which no walk has run since they changed). BR-62.2's
walk by a person who did not write the documents remains the `1.0.0` trigger. Owed under W-18: the collaborator's
`v*` tag push refused.

**2026-10-21 — the side finding resolved.** The owner ran `docker logout ghcr.io` on this machine (*"removing
credentials…"*). After it: `auths: []`; `docker pull …:1.0.0-beta.7` ends *Status: Downloaded newer image*;
`docker image ls` shows one line, ID `b54d271261d6`, the digest CI published. So the stored sign-in **was** the cause
(measured, no longer inferred), and A2's *If it differs* fix works as written. Still unexplained: the earlier pull with
an empty `DOCKER_CONFIG` was also refused, so this Docker found the sign-in by another route; it does not change the
document.

---

## 2026-10-21T21:00:00Z — Tracking stays as ratified (NFR-35 in U12); frameless mode logged as W-20

Owner: *"things like work items, bugs, and feature requests now should go into github tools … this probably should
include the remaining units?"* On checking: this is **Question 21 = A**, ratified as **NFR-35** (issues as the backlog,
a W-id → issue pointer table), scheduled in **U12** and not yet done. Owner (question prompt): **keep it in U12**. On
how bugs and features are kept apart, owner: *"'bugs, broken items, etc...' should be separate from feature requests.
Not sure how these sort of things are usually tracked in github, I'm guessing they have a standard process for
this?"* Explained: one tracker separated by the `bug`/`enhancement` labels and *Bug report*/*Feature request* issue
forms (common for small projects), or bugs in Issues and ideas in GitHub Discussions (larger projects). Recommended
the first; the owner's choice is open (and whether the two forms go in now, before U12, as the repository is public).

Owner's UI idea, a **frameless app window that scales to fit**: *"This is a feature request not an issue... issues
are bugs or problems, this is an enhancement."* Logged as **W-20** (enhancement) with the owner's words and the
feasibility questions to probe; no UI unit exists, so it re-enters Inception when scheduled.
## 2026-10-21T20:30:00Z — 1.0.0-beta.8 live and published; GitHub Releases announce new versions

**beta.8** (owner: *"lets build beta.8 and get a clean build before starting u10"*): PR #17 (version in
`package.json` and its checked copies) merged by the owner; backup taken by the owner; `npm run release -- --apply`:
verify 1,734 pass / 0 fail, build, deploy, healthy, tag. Live: `healthy`, image `spotify-companion:1.0.0-beta.8`,
*App version 1.0.0-beta.8*, 1,514 plays, 0 gaps. Issue #14's fix seen on the live app: light mode emulated after a
fresh reload (no injected style), all five labels `rgb(242, 243, 245)`. The owner pushed the tag (*"Bypassed rule
violations … creations being restricted"*); run 39664055744 all green; publish *Login Succeeded*, `publishDecision:
publish 1.0.0-beta.8`, `digest: sha256:f885c7be…`; anonymous manifest HTTP 200.

**How users learn of a new version** (owner: *"how do users know a new version is available, and do we need an
'update' feature"*). Updating is already **FR-79** (U10). Knowing was covered nowhere. Owner, *"Yes to both"*: (1)
every release gets a **GitHub Release** with notes, a pre-release while the version is a beta, published by the owner
after the tag push; first one `v1.0.0-beta.8`. Documented in INSTALL-APP (the current-release line and *Updating*),
INSTALL-DEV (*Updating*), README (*Status*), CONTRIBUTING and CLAUDE.md (the release steps). ⚠️ *Watch → Custom →
Releases* is written from GitHub's interface, not walked. (2) An **in-app "newer version available" notice** goes to
the U10 requirements round as questions (show it at all; opt-in or opt-out; how often), because it would be the app's
first outbound call to a service that is neither Spotify nor MusicBrainz: a privacy and security posture decision for
the owner. Rejected for now: having CI create the Release (it would need `contents: write` in the publish job).

## 2026-10-21T22:00:00Z — Questions 34–36 answered (A, B, A): FR-81, an update notice on by default

Owner (question prompt, U10 session start): **Q34 = A**, one line in Settings beside the version and a status-bar
indicator only when a newer version exists, never updating anything itself; **Q35 = B**, **on by default** with a
Settings switch to turn it off, *against the recommendation* (A, opt-in), which would have kept a fresh install's
outbound traffic to Spotify and MusicBrainz; **Q36 = A**, at most once a day plus once shortly after start, one
anonymous `GET …/releases?per_page=10`, silent on failure, outside the Spotify poll budget. Ratified as **FR-81**
(priority **Should**, set by the agent: a notice is not data safety; the owner may change it).

⚠️ Consequence recorded so it is not lost: **every install now calls GitHub by default**, which tells GitHub the
user's IP address and, from the timing, that they run the app. No NFR names the permitted outbound services, so
nothing is amended; the Settings sentence saying what is sent and to whom is the user's only notice, and Functional
Design must keep it next to the switch. Rejected: opt-in (A) and a manual button only (C).

State correction: the *Current Stage* line still said `1.0.0-beta.7` live; `1.0.0-beta.8` is (container
`spotify-companion:1.0.0-beta.8`, healthy, read 2026-10-21). Issue #14 is closed (19:32Z).

## 2026-10-21T22:30:00Z — Bugs and feature requests kept apart: labels and two issue forms, added now

Owner: *"If (bug/enhancement labels plus two issue forms) is a standard approach for this I'm ok with that."* It is:
GitHub creates `bug` and `enhancement` in every repository (both present here; issue #14 already carries `bug`), and
issue forms in `.github/ISSUE_TEMPLATE/` are its built-in mechanism. Owner (question prompt): add the forms **now**,
not in U12, because the repository is public. Brought forward from NFR-39: the two forms only; the PR template,
Dependabot, Discussions and NFR-35's W-item migration stay in U12.

Added: *Bug report* (labels `bug`; asks for the *Version* line from Settings → Run diagnostics…, the install route,
and the colour scheme, as issue #14 hid in light mode; warns against pasting credentials), *Feature request* (labels
`enhancement`; asks for the need before the solution), and `config.yml` with **blank issues off** (the agent's
choice, so every issue arrives labelled; reversible in one line) and a link to private vulnerability reporting
(`enabled: true`, read 2026-10-21). CONTRIBUTING points to the chooser. Verified: the three files parse as YAML.
⚠️ **Not verified**: GitHub's own form-schema check runs only once the files are on `main`; open
`/issues/new/choose` after the merge.

## 2026-10-21T23:30:00Z — U10 Functional Design plan opened (Q1–Q6); issue forms seen live

Owner, after PR #21 merged: *"looks good... I see issue and feature options."* The two issue forms render on GitHub,
so GitHub's form-schema check passed (the one item the 22:30Z entry left unverified).

**U10 FD plan** (`construction/plans/u10-functional-design-plan.md`). Measured for it, not reasoned:
- The scheduled snapshots (FR-56/FR-80) are **CSV exports**, one flattened row per play, with no decision log,
  skip attempts, trails or rules; *Restore backup* accepts only the archive. Built as worded, FR-80 would restore
  nothing.
- *Create backup* streams its archive to the browser and deletes it: **no backup is kept on disk**, which FR-76's
  "bounded number kept" assumes.
- From a throwaway container (what FR-79's `update` is), `host.docker.internal:3010` → **`403 Invalid Host or
  Origin`**; with a `localhost` Host header → **`200`**. Not a defect: the peer check is off in the container
  deployment by design (`TRUST_PUBLISHED_PORT`, 2026-09-05) and the `127.0.0.1` publish is the boundary, which admits
  any process on this machine, containers included. Recorded so it is not rediscovered as a breach. Not probed: the
  same on Linux (U11's NAS).
- FR-77's lock file: exclusive create refused with **`EEXIST`** in both directions across the Rancher bind mount
  (throwaway container and scratch folder; `data/` untouched); heartbeat visible; clocks within 1 s. Stale takeover by
  unlink-and-create can race between two takers; the rules must close it.
- The MusicBrainz User-Agent carries the user's contact address (NFR-14); FR-81's GitHub request must not reuse it.

Questions: Q1 how `update` gets its backup (recommended: the updated app backs up on its first start, rewording
FR-79), Q2 one kind of kept backup, the verified archive in `data/backups/`, rotated per kind (rewording FR-56/80),
Q3 which processes take the lock, Q4 how far `data-dev/` reaches, Q5 kept backups in Settings, Q6 a story. FR-81 added
to the U10 rows of `execution-plan.md` and `unit-of-work.md`. U10's `HANDOFF.md` created. Business rules start at
BR-78 (BR-77 is taken).

## 2026-10-22T00:30:00Z — U10 FD Q1–Q6 answered (all A); Functional Design written

Owner (question prompt): **Q1 = A** the updated app backs up before its first run; **Q2 = A** one kind of kept
backup, the restorable archive in `data/backups/`, rotated per kind, CSV timer retired; **Q3 = A** the lock covers the
app and every writing script, replacing `docker ps`; **Q4 = A** `data-dev/` for `npm start` only; **Q5 = A** status in
Settings, no list; **Q6 = A** US-33. Requirements amended to match, each marked in place: **FR-76(a)** (a version
change also triggers the backup), **FR-79** (no call to the running app), **FR-80** (the archive, rotated per kind),
**FR-56** (superseded by FR-80). US-33 added with its traceability row.

FD written: `construction/u10-data-safety/functional-design/` (BR-78…BR-86). **Decisions the agent made, for the
owner's review** (none is a security-posture change):
- The startup lock **watches** the heartbeat for one stale window instead of judging the lock's age, because a
  container that `docker compose up -d` just killed leaves a lock that looks fresh. Staleness never compares two
  clocks. Takeover goes through an exclusive-create mutex and re-reads the token, closing the race the probe found.
- The update check's startup request is **skipped when the last check was under an hour ago**: FR-81 says *once
  shortly after start*, and a restart loop would make that a GitHub request (and a disclosure) per restart. A
  refinement of FR-81, not a change of its intent.
- `npm run release` **refuses** when the running app cannot be reached; `--app-is-down` overrides that one refusal,
  since the new version still backs up before its first run.
- **Five** before-change backups kept (configurable); scheduled keep stays `SNAPSHOT_KEEP` (14).
- The last app version is stored **in the database** (a one-row table, by a new migration), because it belongs to
  the database: a restored file brings its own.
- A new **Settings → Version** section (the version appeared only inside a diagnostics run), and diagnostics gains a
  **warn** level.
Rejected: a list of kept backups with restore buttons (Q5 = B); judging lock staleness by age; reusing the MusicBrainz
User-Agent (it carries the contact address).

## 2026-10-22T01:00:00Z — U10 Functional Design APPROVED (owner); NFR Design plan opened

Owner, after the FD completion message: *"continue"*, read as approval to proceed to NFR Design (the message's
*Continue to Next Stage*). The six agent decisions named in the 00:30Z entry stand as approved with it.
NFR Requirements skipped, as for U1–U9. NFR Design plan: `construction/plans/u10-nfr-design-plan.md`.

## 2026-10-22T02:00:00Z — U10 NFR Design written; Status light and Diagnostics button added (owner)

Owner (question prompt): **Q1 = A** heartbeat 5 s, stale window 30 s; **Q2 = A** free-space check before each kept
backup (2 × database + WAL + 100 MB; short → scheduled skipped and reported fail, before-change refused; nothing
deleted to make room). **Q3 = X**: *"To keep the main screen clean (we're going to simplify it quite a bit when we get
to UX/UI unit) lets include a "Status" indicator light/text with "check diagnostics page" as the pop up text. also
maybe we should promote "Diagnostics" to a button between settings and rules?"* Follow-ups, all the recommended
option: the Status light reacts to U10's conditions now and is extensible (whether today's five indicators fold into
it is the UX/UI unit's call); it is **always visible**; Diagnostics becomes a header button **Settings · Diagnostics ·
Rules** in U10. **FR-63 amended** in place; the approved FD gains **BR-86.5–86.6** and `frontend-components.md` §3a.

Facts measured for the plan: a gzip of the database file is 3.0 MB with a further 4.1 MB in its WAL (so an archive is
≈ 3–5 MB today); every request carrying an `Origin` is already checked, so the new write routes need no new defence;
the writing scripts already import `src/` under `tsx`, so one lock module serves both.

Written: `construction/u10-data-safety/nfr-design/` — **P-76…P-87**, **LC-69…LC-80**, **PBT-79…PBT-89**. Schema v7 →
v8. Rejected: judging lock staleness by age (P-76); keeping `docker ps` beside the lock (P-79: two guards answering
one question differently); a retry loop that reopens history mid-run (recovery stays a restart).

## 2026-10-22T03:00:00Z — U10 NFR Design APPROVED (owner); Infrastructure Design written

Owner, after the NFR completion message: *"continue"*, read as approval. Infrastructure Design plan:
`construction/plans/u10-infrastructure-design-plan.md`.

Facts measured: three compose files each mount `./data` and `./state` as directories; existing *App only* folders keep
their compose file (only the image line changes), so U10 must run with no new variable; the entrypoint creates and
chowns `SNAPSHOT_DIR`; `.gitignore` names `SNAPSHOT_DIR` as the way to keep copies elsewhere; `verify:up` starts with no
history; `npm run release` waits 180 s for health.

Owner (question prompt): **Q1 = B**, backups **always** in `data/backups/`, *against the recommendation* (an optional
`BACKUP_DIR`). ⚠️ **Residual risk accepted**: the database and its backups share one deletion event (`git clean -xdf`,
a lost disk); the documents will tell users to copy `data/backups/` elsewhere. **Q2 = A**, the first U10 deploy is
rehearsed on `:3011` with a restored copy of the owner's backup, including the live cross-mount lock probe.

Written: `construction/u10-data-safety/infrastructure-design/` — **IN-U10-1…8**. Agent decisions: `SNAPSHOT_DIR`
retired (ignored with one log line if an old folder sets it; CSV files untouched); `SNAPSHOT_INTERVAL_HOURS`,
`SNAPSHOT_KEEP`, `SNAPSHOTS_ENABLED` keep their names for the scheduled kind; before-change backups cannot be turned
off; `BEFORE_CHANGE_KEEP` optional (default 5); `data-dev/` ignored by git and the image build.

## 2026-10-22T03:30:00Z — U10 Infrastructure Design APPROVED (owner); FR-82 backup reminder added

Owner: *"continue to next step but because of the change to "user is responsible for backing up their db" I'd like to
add a diagnostic warning (yellow) that asserts if the user has not downloaded a backup in more than a week. (unless
they opt-out by shutting it off, which would make sense if the entire hosting environment is automatically backed up
for instance)."* Read as approval of Infrastructure Design plus a new requirement from the owner, ratified as stated:
**FR-82** (`requirements.md` §3.10). Folded into the approved designs as additions, each marked *added 2026-10-22*:
**BR-87** (and BR-86.5's sources, BR-86.7), `frontend-components.md` §6, **LC-81**, **PBT-90**, **IN-U10-9**; US-33
gains an acceptance line and FR-82.

Agent decisions, for review: only a **completed** *Create backup* download counts (not a click, not kept backups,
which share the disk); a fresh install's week starts at its **first run**; the dates live in `state/` so a restore
cannot roll them back; the reminder is **warn**, never fail. Next: Code Generation plan.

## 2026-10-22T04:00:00Z — U10 Code Generation plan written; approval requested

`construction/plans/u10-code-generation-plan.md`: 16 steps, pure decisions first (each with its property test and
positive control), then shells, wiring, UI, scripts, infrastructure files and documents; one commit per step on
`u10-code-generation`, branched from `main` after PR #22 (the designs) merges. Nothing deploys in Code Generation;
the first deploy is Build & Test's rehearsal (IN-U10-8). Approval prompt shown to the owner at this timestamp.

## 2026-10-22T04:15:00Z — U10 Code Generation plan APPROVED (owner)

Owner: *"approved plan, merge is marked as a draft... ready to move it forward?"* Plan approved as written; PR #22 (the
designs) marked ready for review at the owner's request. Code begins on `u10-code-generation` once #22 merges.

## 2026-10-22T05:30:00Z — U10 Code Generation done (16 steps); a fresh-install defect found and fixed

All 16 steps of the approved plan, one commit each on `u10-code-generation`, `npm run verify` green after each (1,826
pass, 0 fail at the end). Summary, deviations and verification: `construction/u10-data-safety/code/code-summary.md`.

**Found by the work, not by review:**
- 🔴 **A fresh install would never have recorded.** Running the BUILT app on an empty data folder: migration 0→8 made
  a before-change backup due, and a backup of an empty database does not verify, so the app refused to migrate and
  ran display-only. Every unit test had started from a v7 database. Fixed in its own commit: schema 0 means nothing to
  protect. **BR-79.1 amended** in place.
- A **weak property** (PBT-84): *none written yet* mutated to `ok` passed every test; a targeted property now fails.
- `repair-backfill-timestamps.mjs` wrote with `--apply` and had **no guard at all**; it now holds the writer lock.
- The plan's `docker compose build` would have **overwritten the live `1.0.0-beta.8` image tag**, the rollback target;
  built as `spotify-companion:candidate` instead.
- One step's commit went in with a test failing (the INSTALL-APP image-reference rule); fixed in the next commit.

**Observed live** (the built app, isolated: scratch data, port 3027, no Spotify credentials; then the image): a stale
lock taken over after a real crash, after the 30 s watch; the scheduled backup at startup; one real anonymous request
to GitHub's release list answering *current* (`v1.0.0-beta.8`, page accepted); a completed download clearing the
reminder; the new header, Status light, Settings and diagnostics in light and dark; the image's `update` rewriting
from beta.7 (CRLF and comment kept), doing nothing at beta.8, refusing from beta.9.

Deviations from the designs, each recorded in the plan's step headings: `compareSemVer` in `src/version.ts`;
migrate-on-open kept as the default with `{ migrate: false }`; four lock verdicts; a lost lock exits without touching
the database; `POST` switches and one `GET /api/settings/status`; the existing glyph set for Status; the version
notice beside U8's existing line; header buttons grouped right.

⚠️ **Transition**: the deployed `1.0.0-beta.8` container does not take the lock; until `1.0.0-beta.9` is live,
`docker compose down` before any `db:*` script. Next: Build & Test, beginning with the `:3011` rehearsal, which needs
the owner's **Settings → Create backup** first.

## 2026-10-22T23:10:00Z — U10 Code Generation merged (PR #23, owner); `:3011` rehearsal PASSED on real history

Owner: *"backup taken... retry"*, after merging PR #23. Rehearsal (IN-U10-8), every result in
`construction/build-and-test/u10-build-and-test-summary.md`:
- the owner's backup (1,594 plays, 1,853 decisions, schema v7) restored into `:3011` through *Restore backup*;
- the startup sequence on real data, from the log: lock released by the orderly shutdown, re-acquired, restore swap,
  **before-change backup** (`migration 7→8 · first run with version tracking`, 2.9 MB, 1.6 s), migration 8;
- that backup accepted by *Restore backup* (1,594 / 1,853, v7) while the live database read 1,594 / 1,853, v8;
- the writer lock across the real `D:` mount: a host `db:backup` REFUSED after 31 s naming the container; after
  `docker kill` (no auto-restart: Docker treats it as a manual stop) a host run took over after 30 s; the restarted
  container REFUSED, naming the host process, ran display-only, and its Status light read *fail: Recording is off …
  Check the Diagnostics page.*;
- `verify:down` proved the live deployment unchanged.
Not covered: the *newer version* display (no newer release exists yet) and the release's own backup request, which the
release exercises. Next: version bump to `1.0.0-beta.9` and the release, the owner's.
## 2026-10-23T15:00:00Z — Spotify rate-limited the app; the poll did not back off; my host test runs used real credentials

Owner: *"We have a spotify error "app has exceeded its rate limits". Do we have a log of activity that will tell us if
we were doing something abnormal?"* The live log: two bursts, **10-22 22:00:30Z → 22:10:40Z (195 refusals)** and
**10-23 13:40:44Z → 14:22Z (713+; still going when stopped)**, each refusal one 3-second poll, after a routine token
refresh, with no other activity logged. Owner: the walk environment was likely running with the same Spotify app in
those periods (now shut down and restored to clean), which explains crossing the limit; *"we need to have an effective
response to the error even so."* Owner approved all three of: stop the live container now; make the poll back off;
stop host runs using credentials they were not given.

- **Stopped** the live container at 14:22:27Z (`docker compose down`), owner-approved. `data/` untouched.
- ⚠️ **Correction, mine**: the host test runs of 2026-10-22 (≈02:25Z for ~3 min on `:3027`; 23:04Z for ~2 min on
  `:3028`) were described as making no Spotify calls. They did: the host connector (`.mcp-server`) was unpatched,
  ignored the `SPOTIFY_CONFIG_PATH` I set, and used its own copy of the real credentials (same client ID and refresh
  token as live); both runs refreshed a token and polled every 3 s. U9's code summary recorded that the host checkout
  ignores the variable; I did not apply it. Neither run precedes a burst (20 h before; 1 h after the first ended), so
  they are unlikely to be the trigger, but they were extra traffic, and a second poller, which CLAUDE.md forbids.
- **NFR-17 was not met on the poll path** (a ratified requirement, so this is a fix): the refusal arrives as text
  from the connector, the `Retry-After` header is not visible, and the loop retried every 3 s. Fixed on branch
  `fix-poll-backoff` (`src/pollBackoff.ts`): 30 s, 60 s, 2 min, 5 min, then 10 min per try (or a longer
  `Retry-After` when present); any other outcome returns to 3 s at once; the indicator says *"Spotify is limiting
  this app's requests. Next try in N s."* Positive control: the loop with the backoff ignored fails the test.
- **Host isolation**: `npm run mcp:setup` now patches the host connector exactly as the Dockerfile does and deletes
  the credentials copy (run on this machine: patched, rebuilt, copy removed); the app refuses an unpatched host
  connector, naming `npm run mcp:setup`. Seen live both ways: unpatched → *"…It was not started"*, no Spotify call;
  patched with no credentials → *"configuration file not found at <the given path>"*, **0 token refreshes**.
- 🔴 **A U10 defect found by that run**: the writer lock crashed at startup when the database's folder did not exist
  (`ENOENT`), so the first `npm start` on a machine without `data-dev/` would have crashed. The container is
  unaffected (its entrypoint creates `/data`; App-only `setup` creates `data/`). Fixed: the lock creates its folder;
  a test fails without it.
The live container stays stopped until the owner says to restart it.

## 2026-10-23T21:00:00Z — No persistent message in the status bar (owner direction)

Owner: *"the bottom status bar has a light red text message that spotify is not answering... there is ALSO a red
message at the top of the screen … AND if I click on the spotify status indicator it pops up a THIRD message saying
the same thing. Let's remove ANY persistent error/warning text pop ups in the bottom status bar. The only text that
should automatically display are the labels for the led's … and then if one of the indicators are clicked it's OK for
the pop up message to turn on/off with subsequent clicks. No persistent message in the bottom bar though."*

Removed the status bar's message line in both places that produced it (`statusBar()` and the client's second copy,
`MESSAGE_LEVELS`), its element and style, and the `inMessage` flag that only existed to keep indicators out of it.
`statusBarPrecedence.test.ts` deleted with its subject; a structural test now fails if the element or the client copy
returns (seen to fail with the element put back). Supersedes the 2026-10-04 and 2026-10-11 directions, which had
already removed the halt and the unconfirmed skip from that line. Checked in the browser with Spotify in `fail`:
labels only; a click shows the detail, a second click hides it. The message at the top of the card is unchanged
(not part of the direction). Also 1.0.0-beta.9: tag pushed by the owner; CI published (`publish 1.0.0-beta.9`,
anonymous manifest HTTP 200).

## 2026-10-24T12:30:00Z — Spotify's lockout measured and waited out; U10 closed

- **Measured** (2026-10-23 21:04:55Z, owner-approved, one direct request outside the connector, printing status and
  rate-limit headers only): `currently-playing` → `429`, `Retry-After: 5348` (≈ 1.5 h, until ≈ 22:34Z), body reason
  `QUOTA_EXCEEDED`. The connector hides all three and says only *"The app has exceeded its rate limits"*, which is why
  the poll's backoff (NFR-17 fix) could not use the real wait. Advised the owner **not** to recreate the Spotify app.
- **Stopped** the live container at 21:07:09Z (owner: *"yea stop the container"*) so the poll would not extend the
  lockout.
- **Filed** (owner direction): issue #29, *"if spotify is returning an error where extended information would be useful
  we should get it... and we might also recommend pausing as a way to minimize the outage period"*; issue #30, a pause
  in Diagnostics. Both `enhancement`, linked, awaiting a requirements round. Nothing built.
- **Restarted** 2026-10-24 12:26Z (owner: *"lets restart the app"*) after the same request returned `204` and an
  unchanged refresh token: lock acquired, schema v8, backfill 18 inserted / 32 known, a live decision recorded,
  `/api/health` ok, no refusal in the log. Not seen: the *"Spotify is answering again"* line, since no refusal occurred
  to recover from.
- **U10 closed** by the owner (*"do it"*). CLAUDE.md's "until beta.9 is live" transition notes removed.

## 2026-10-24T13:00:00Z — U11 Off-machine Deployment: Functional Design plan opened

- **Started** by the owner (*"lets start U11"*), choosing it over issues #29/#30 first.
- **Probed Machine 2** (unauthenticated, read-only, from this machine: TCP connects, `GET`s, one TLS handshake):
  80/443/5000/5001 open, **22 refused** (SSH off); DSM 7 (`SYNO.API.Auth` v7) with Container Manager
  (`SYNO.Docker.*`, including `Project`) and `SYNO.OAUTH.*`; `/webman/sso/.well-known/openid-configuration` → `403`
  on 5000/5001, and on 80/443 a `200` whose body is only DSM's redirect page (read, not assumed). So DSM's OIDC
  capability is **unknown**, not absent. Certificate: DSM factory default (`CN = synology.com`). Published
  `1.0.0-beta.9` manifest: single-platform (`amd64`).
- **Found**: `SqliteHistoryRepository` sets `journal_mode = WAL` without reading the result; measured with
  `node:sqlite` on `:memory:` that the call does not throw and the mode stays `memory`. A volume without WAL would
  go unnoticed. Proposed as a business rule; nothing changed in code.
- **Corrected before writing**: a draft line claimed the app "refuses to run" without WAL. Checked the code: it does
  not. Removed.
- **Plan**: `construction/plans/u11-functional-design-plan.md`, Q1–Q11 (role, registrations, identity provider,
  proxy, address and certificate, who is admitted, what a signed-in browser may do, deploy path, install document,
  exit-test counts, story) and six DSM values for the owner. Q3 and Q8 are security posture: options written, not
  decided. Noted in Q8: the repository is public, so U9-c's read-only GitHub deploy key is no longer needed.

## 2026-10-24T13:27:00Z — U11 FD plan: the NAS's security tools; Q3's recommendation revised

- **Owner**: SSH is on **port 222**; *SSO Client* (Security tab) available, not configured; *OAuth Service* installed,
  no apps; *Secure SignIn* installed, 2FA in use for DSM; *SSO Server* available, **not installed**. *"Ideally I'd
  like to avoid needing access to the primary NAS environment for this work but it may be needed"* … *"I'm guessing
  we need a level of access for dev and (possibly different) level of access for the running app."*
- **Probed** port 222 with an unauthenticated connection: SSH offers `publickey,password`.
- **Plan Section 2a added**: four kinds of access (signing in to the app; the running app, which needs **no** NAS
  account; deploying; one-time setup by the owner) and what each DSM tool does (Synology's documented behaviour,
  **not probed**): only *SSO Server* provides OIDC; *OAuth Service* (DSM resource grants) and *SSO Client* (DSM's own
  sign-in) are not needed. The `403` on discovery is consistent with SSO Server not being installed.
- **Q3's recommendation revised** from "probe A (DSM SSO Server) first" to **B** (identity provider in a container,
  DSM untouched), following the owner's stated preference. Still the owner's decision.

## 2026-10-24T13:35:00Z — U11 FD Q3 = A (DSM SSO Server); how to configure it left open

- **Owner**: *"I'm OK with using SSO Server since it's a synology product and is part of the already active update
  process. For configuration we can either walk through it interactively OR I can provide limited access to the
  synology OS for tasks."* A full NAS backup (to a separate backup appliance) is running; after it, *"we could use more
  advanced automation if needed (synology mcp module …) with relatively low risk."*
- **Recorded**: Q3 = A, conditional on probing SSO Server once installed. Supersedes the 13:27Z recommendation of B.
- **Raised, not decided** (security posture): the backup lowers the cost of a *configuration mistake*; it does not
  lower the *credential* risk of an agent holding DSM administrator access (the credential's reach, and an agent
  acting on content it reads). Offered: walk-through for the one-time SSO Server setup; a limited account or MCP only
  if a later task needs repeated NAS changes.

## 2026-10-24T13:40:00Z — U11: SSO Server configured by hand

- **Owner**: *"we can start with manual configuration."* SSO Server is installed and configured by the owner,
  walked through step by step; the agent reads results only from this machine, unauthenticated (the discovery
  document). No DSM credential is given to an agent. A limited account or a Synology MCP server stays possible later
  and is a separate decision.

## 2026-10-24T13:46:00Z — U11: SSO Server's defaults; Machine 2 has a global IPv6 address

- **Owner** (SSO Server, General Settings): account type *Domain/LDAP/local* only; Server URL `https://<Machine 2's
  name>:5001` (default).
- **Probed** from this machine: the name resolves to a **global IPv6 address** (`2606:…`), not `192.168.0.223`;
  `https://<name>:5001/` → `200`.
- **Raised to the owner, not decided** (security posture): whether inbound IPv6 from the internet reaches Machine 2.
  The LAN's "non-forwarding" description covers IPv4 port forwarding; IPv6 has no NAT, and reachability depends on
  the router's IPv6 firewall. Not tested (needs a vantage point outside the LAN).

## 2026-10-24T13:50:00Z — Correction to 13:46Z: Machine 2's name does resolve to 192.168.0.223

- The 13:46Z entry said the name resolves "not to `192.168.0.223`". **Wrong**: the probe printed only the **first**
  record returned. Listing all of them, the name has an `A` record (`192.168.0.223`) and an `AAAA` record. Found by
  the owner (`ping` showed IPv4). The posture question raised there is withdrawn as outside U11 (owner). Plan
  Section 4 Q5 note corrected.

## 2026-10-24T14:20:00Z — U11: SSO Server serves OIDC (test certificate); recorded in research-findings

- **Owner** (DSM, by hand): imported a **test** certificate for `<Machine 2's name>.local` from a CA generated on this machine
  (name-constrained to Machine 2's names and address; the constraint **seen to refuse** a `www.google.com`
  certificate signed by the same CA, `openssl verify`: `permitted subtree violation`; that certificate deleted).
  The CA's key stayed off the NAS. Server URL `https://<name>.local:5001` saved; OIDC enabled (a first attempt was
  not saved: the endpoint still said `not enabled`).
- **Probed**: discovery `200`, issuer derived from the Server URL, one RS256 key, claims include `sub`, `aud`,
  `groups`. ⚠️ Port 5001 still serves the factory certificate. Saving the Server URL did **not** prove the
  certificate is served (owner's doubt, confirmed by measurement). Details: `research-findings.md`.

## 2026-10-24T14:45:00Z — U11: SSO Server on port 9443 with the test certificate; Q5 answered

- **Owner** (DSM, by hand): Let's Encrypt ruled out (*"needs a public address"*); own CA chosen (*"option A does sound
  like the best way to go"*). DSM's *Create certificate* had no self-signed option. SSO Server moved to its own
  HTTPS port (`5443` refused as reserved; `9443` accepted); test certificate assigned to `ssoserver-9443` only;
  Server URL `https://<name>.local:9443`.
- **Probed**: 9443 serves the test certificate, verified against the test CA alone; controls refused without it
  (curl and Node). Issuer moved to 9443, same signing key. 5001 keeps DSM's factory certificate.
- **Q5 = own CA** recorded in the plan, with what is still open (key custody, renewal, the name, the app's port).

## 2026-10-24T15:00:00Z — U11: one real SSO Server sign-in probed

- **Owner** registered a throwaway OIDC application and signed in once (Chrome, privileged account, second factor
  asked for). A read-only account loops at sign-in and is not logged by SSO Server (owner's reading: it cannot use
  DSM; not verified). The first sign-in landed on SSO Server's account portal; the authorize link opened again went
  straight through.
- **Measured** (scratchpad script; decoded claims only): RS256, signature verifies, altered signature refused; `aud`
  = application ID; `sub` = the DSM user name; no `amr`/`acr`; **ID token lifetime 180 s, no refresh token**.
  Recorded in `research-findings.md`, with the consequence for Q4 noted in the plan (not decided).
- The one-time code was pasted into the chat by the owner; it was redeemed seconds later and is spent.

## 2026-10-24T15:02:00Z — U11: silent re-sign-in (prompt=none) works while signed in

- Owner ran the probe's `prompt=none` link: immediate redirect with a code, a valid 180 s ID token. `auth_time` is
  reset to the new token's time. Not tested: the no-session case, and SSO Server's session length.

## 2026-10-24T15:06:00Z — U11: prompt=none without a session shows sign-in; probes cleaned up

- Incognito, no SSO Server session: `prompt=none` showed the sign-in page (not `login_required`). The owner signed in
  (privileged account, second factor) and it **looped**. This weakens the earlier "read-only account cannot use DSM"
  reading of the first loop: the privileged account loops too. Recorded in `research-findings.md`.
- **Cleaned up** (agent): the probe stopped; `client.json` (the probe application's secret) and the callback files
  deleted from the session scratchpad. Owner to delete the *Spotify Companion probe* application in SSO Server. The
  test CA and certificate stay until the real CA replaces them.

## 2026-10-24T15:15:00Z — U11: probe application deleted; Q4a written

- **Owner** deleted the *Spotify Companion probe* application in SSO Server (*"done"*).
- **Q4a** added to the FD plan as Q4's follow-up: what carries the session past the 180 s ID token. A (proxy signs
  forwarded requests; unverified feature), ⭐ B (the app is the OIDC client with its own signed session cookie, no
  proxy; amends NFR-29), C (repeat sign-in; measured not to work cleanly). Security posture: the owner's.

## 2026-10-24T16:57:00Z — U11: Q4a = B

- **Owner** (*"Ok lets go with B"*): the app is the OIDC client (authorization code with PKCE), verifies SSO Server's
  ID token once at sign-in, then keeps **its own signed session cookie**, checked by `decideAccess` on HTTP and the
  WebSocket upgrade. No proxy; the app serves TLS itself.
- **Rejected**: A (`oauth2-proxy` signing forwarded requests; its signing feature unverified, one more service and a
  shared key); C (repeat sign-in; measured not to work cleanly past SSO Server's session).
- **Consequence**: NFR-29 as written ("behind a proxy … trusted-proxy mode … identity token on every request") no
  longer fits. Amended wording proposed in the FD plan's Q4a answer; **not yet ratified**, so FD does not start on it.
## 2026-10-24T17:28:00Z — U11: owner answers Q1, Q2, Q6–Q11

- **Q1 = A** (trial, then the move), with the owner's addition: the app must support **both** a simple local-only
  deployment (today's "only this machine" protection) **and** the server deployment this unit develops. Consistent
  with NFR-29's "local-only stays the default mode".
- **Q2 = A** (the NAS gets its own Spotify registration) · **Q6 = A** (exactly one identity) · **Q7 = A** (everything
  the local app can do) · **Q8 = B, with A for the first deployment** · **Q10 = A** (every table counted) ·
  **Q11 = A** (US-34).
- **Q9** (neither A nor B as written): the install instructions target **any container host** with the needed services
  (an OIDC provider among them), and do not assume Synology; host-specific steps go in labelled subsections
  (*For Synology deployment*) inside each step, so other hosts can be added later. Q3's answer gained the same note.
- Still open: ratification of the proposed NFR-29 wording; Section 3's DSM values.

## 2026-10-24T17:45:00Z — U11: NFR-29 amendment ratified; Machine 2's hardware

- **Owner** ratified the amended NFR-29 (*"nfr-29 ratified"*): the app signs the user in through an external OIDC
  provider, verifies its signed ID token once, then requires a session the app itself signed on every request, HTTP
  and WebSocket upgrade, through `decideAccess`; the app serves TLS. Written into `requirements.md`; a dated
  amendment note added to `unit-of-work.md` §U11 (its original sentence kept).
- **Owner** gave Machine 2's values: DS1517+, Intel Atom C2538 (4 cores, 2.4 GHz), 8 GB, DSM 7.2-64570 Update 4.
  x86-64, so the published `amd64` image fits and no `arm64` build is needed. Not measured: whether the image's Node
  runtime starts on a CPU without AVX; the trial checks it first. Still open (none blocks the FD): Container Manager
  version, the data volume and its file system, free RAM.

## 2026-10-24T17:51:00Z — U11: Section 3 filled

- **Owner**: Container Manager 24.0.2-1535 (Docker Inc., published by Synology), on Volume 1. Volume 1: RAID 6,
  14.7 TB formatted, 6.2 TB free. RAM 24 % in use of 8 GB. The volume's file system was not given; not blocking, since
  the proposed startup WAL check measures WAL on the real volume.

- **Owner**: Volume 1 is **Btrfs**. WAL on it is still measured by the startup check, not assumed.

## 2026-10-24T17:58:00Z — U11: Functional Design written

- **Owner**: *"go"*. Written in `construction/u11-off-machine-deployment/functional-design/`: business-logic-model
  (two access modes; the sign-in; admission; the live connection; sign-out; TLS and keys; WAL; the trial, exit test
  and move; releases; host-agnostic install), business-rules **BR-88 … BR-99**, domain-entities, frontend-components.
- **US-34** added to `stories.md` (Q11 = A), covering NFR-29.
- **Proposed, for the owner at review** (security posture): the session lifetime, **7 days** absolute, configurable
  1 h … 90 days (BR-91.3). Also chosen here and open to change: `SameSite=Lax` with a required `Origin` and
  `ingestGuard` on every state-changing request (BR-92.4), because the callback arrives by a cross-site redirect;
  revocation by replacing the session key (*Sign out everywhere*), with single sign-outs remembered only until restart
  (BR-94).
- **Rejected in design**: a health or loopback exemption from sign-in in server mode (Q7 = A; no healthcheck exists);
  a plain-HTTP listener in server mode; storing the provider's tokens.
- **Carried**: the OIDC library (NFR Design); name, port, CA key custody and renewal, the deploy user (Infrastructure
  Design); the sign-in loop retest (before Code Generation is accepted; if it persists, Q3 returns).

## 2026-10-24T18:04:00Z — U11: Functional Design approved; NFR Design plan open

- **Owner**: *"continue"*, in reply to the FD completion message, read as approval of the Functional Design **as
  written**, including the proposed 7-day session lifetime (BR-91.3) and `SameSite=Lax` (BR-91.4).
- NFR Requirements skipped, as for U1–U10. NFR Design plan written: `construction/plans/u11-nfr-design-plan.md`,
  Q1 (OIDC library: ⭐ `openid-client` 6.8.8, MIT, measured on npm today), Q2 (session MAC: ⭐ HMAC-SHA256 on
  `node:crypto`), Q3 (tests: ⭐ in-process fake provider plus one live acceptance), Q4 (loop retest: ⭐ Code
  Generation's step 1), Q5 (certificate renewal: ⭐ restart), Q6 (repeated sign-ins: ⭐ bounded pending set only).
  Allocates P-88, LC-82, PBT-91 onward.
- Still awaiting the owner: what to do about Machine 2's name in pushed commit `015e836` (redaction committed
  locally, not pushed).

## 2026-10-24T18:12:00Z — U11: recording made independent of access; NFR Design written

- **Owner**: *"The app as deployed should run indefinitely on the data collection side (other than for cert renewal
  of course), but user logins can have a limited session length."* The 7-day session lifetime stands for sign-ins.
- **FD amended after approval** in consequence: **BR-88.4** (a refused server configuration opens no listener but
  **no longer exits**, so recording continues; first written as an exit, which would have stopped recording),
  **BR-88.6** (a provider issuer mismatch refuses sign-in instead of refusing to start), **BR-91.6** added (nothing on
  the poll and record path reads access, sessions or the provider; a structural test enforces it). Frontend gains
  the `provider-mismatch` sentence.
- **Owner**: NFR Design **Q1–Q6 all A** (*"the 6 questions all can take the recommended path"*). Written:
  `nfr-design/nfr-design-patterns.md` (**P-88…P-101**), `nfr-design/logical-components.md` (**LC-82…LC-96**,
  **PBT-91…PBT-100**). The deploy command's property test is left to Infrastructure Design with the deploy user.
- **Owner**: rewrite the branch history to remove Machine 2's name (pushed in `015e836`). Done next.

## 2026-10-24T18:27:00Z — U11: NFR Design approved; Infrastructure Design plan open

- **Owner**: *"Continue"*, in reply to the NFR Design completion message: approved.
- **Branch history rewritten** (owner's instruction): Machine 2's name replaced by a placeholder in all 27 branch
  commits (`git filter-branch` over `origin/main..HEAD`; final tree unchanged), force-pushed with a lease; no
  branch commit on GitHub contains it, verified after fetching. Local copies of the old history removed. ⚠️ GitHub
  may still serve the old commit by its exact ID until its own garbage collection; nothing references it.
- Measured for the Infrastructure Design plan: Machine 2's ports 3010, 3443, 8443 closed, 9443 open; a container on
  this machine's Docker Desktop resolves the `.local` name (through Windows; not representative of the NAS), and a
  fixed host entry resolves it regardless.
- Plan written: `construction/plans/u11-infrastructure-design-plan.md`, Q1–Q10. Q5 (CA key custody) is a
  security-posture decision, the owner's. Q7 is a fact (which devices).

## 2026-10-24T18:43:00Z — U11: Infrastructure Design written

- **Owner**: *"accept recommendations for all questions"*: Q1–Q6 and Q8–Q10 = A. **Q7** (which devices open the app)
  is a fact with no recommendation, so it stays open as a follow-up; the design covers Windows, macOS, iOS and
  Android until then.
- Written: `infrastructure-design/infrastructure-design.md` (**IN-U11-1…IN-U11-10**: host services, the server
  compose with `extra_hosts` and the LAN-address-only publish on 3443, `setup --server`, the certificate script and
  renewal, CA key offline, provider registration, secrets files, the deploy path, off-disk copies, monitoring) and
  `deployment-architecture.md`.
- Found while designing: (1) a file-level host backup of `history.db` taken while the app writes may be
  inconsistent; the archives in `data/backups/` are the copies to restore from (IN-U11-9). (2) The sign-in loop
  retest must run on Machine 2, since the CA is constrained to its names; how the step-1 build gets there is for the
  Code Generation plan. (3) DSM may allow SSH only to administrators (believed, not measured); if so, the deploy
  path (IN-U11-8) returns.

- **Owner**, Q7: *"This machine (windows 11) will be used for now..."*. The install guide covers Windows (current-user
  trusted root; Firefox's own store noted); other devices, and the `.local` check on a phone, when they are used.

## 2026-10-24T19:05:00Z — U11: Infrastructure Design approved; Code Generation plan written

- **Owner**: *"approved"*, in reply to the Infrastructure Design completion message.
- Plan written: `construction/plans/u11-code-generation-plan.md`, 17 steps. **Part A** (1–9) builds only what the
  sign-in loop needs, ending in a candidate image; **Step 10 is the P-95 gate**: the first deployment by hand
  (deployment-architecture §4 steps 1–4, no Spotify registration on Machine 2) and at least five recorded sign-ins.
  A persistent loop stops Code Generation and returns FD plan Q3. **Part B** (11–16): live connections and sign-out,
  frontend, Diagnostics and WAL, structural and secrets guards, documents. **Part C** (17): the restricted deploy
  path, probed first.
- Refinement of P-95, stated in the plan: the Step 1 build includes the full admission rule (Step 3), so a completed
  sign-in lands on the app itself rather than on a page written only for the test. With no Spotify registration,
  Machine 2 shows no data.
- **Found while planning** (measured): `node:22.23-bookworm-slim` has no `openssl` program, so the certificate tool
  as designed (IN-U11-4, `scripts/`) needs a clone that an App-only install does not have. Put to the owner as **Q2**.
- Open for the owner: **Q1** (Step 1 build to Machine 2: image file by hand ⭐ / pre-release tag), **Q2** (image
  `certs` command with `openssl` ⭐ / repository script only). Awaiting answers and approval of the plan.

## 2026-10-24T19:20:00Z — U11: Code Generation plan approved

- **Owner**: *"approve the plan and defaults for q1/2"*. **Q1 = A**: the Step 1 build reaches Machine 2 as an image
  file copied by hand; nothing is published. **Q2 = A**: the image gains a `certs` command and `openssl` (a
  security-posture choice, the owner's: a program in the published image that only `certs` uses). The P-95
  refinement (the Step 1 build includes the full admission rule) is approved with the plan.
- Code starts on `u11-code-generation`, branched from `u11-functional-design` because the design pull request is not
  yet opened (it waits for the owner's go-ahead); it is rebased onto `main` once that is merged.

## 2026-10-24T23:15:00Z — U11 Code Generation: Part A (Steps 1–9) done; Step 10 is the owner's

- Branch `u11-code-generation` (from `u11-functional-design`; the design pull request is not opened). One commit per
  step, `npm run verify` green after each; details and deviations in the plan, per step.
- **Found by positive controls and the fake provider** (each fixed, each now failing a test if undone):
  `openid-client` 6.8.8 does not verify the ID token's signature for a token from the token endpoint unless
  `enableNonRepudiationChecks` is applied (a tampered signature and an unpublished key were admitted); it does not
  refuse a future `iat`; PBT-99 was too weak to see a store that kept consumed entries or had no cap; Steps 4–5's pure
  modules were never registered with `purity.test.ts` (an unasserted text replace on a CRLF file).
- **Found in the design's gaps**: `ingestGuard` used the loopback origin rule, which would refuse every save in server
  mode; the image `HEALTHCHECK` asked plain HTTP on loopback, which server mode refuses. Both fixed.
- **Deviations** (recorded in the plan): an unknown `ACCESS_MODE` stops serving rather than starting (BR-91.6 over
  BR-88.1); `/auth/signed-out` is an open route; the scripted-player guard test is replaced by file-level tests of
  `configureAccess` and a pin on `server.ts`'s order; the `openid-client` pin moved from Step 1 to Step 5; `jose` held
  at 6.2.12 (6.2.13 is four days old).
- **Candidate image** `spotify-companion:candidate-u11-signin` (`sha256:d61fd8d4…`, from `18da3ff`) run isolated on
  this PC in server mode, with a refused configuration, and in local mode; every admission result as designed. Not
  observed: plays recorded while not serving (no Spotify credentials in an isolated run). Saved as an image file
  (Q1 = A). The live `1.0.0-beta.9` container was not touched.
- Next: Step 10, the deployment by hand and the sign-in retest, by the owner with guidance.

## 2026-10-25T01:10:00Z — U11 Step 10: the P-95 gate; owner chooses option A

- Deployed by hand on Machine 2 with the candidate image (CA and certificates made on this PC by `npm run certs`; SSO
  Server's certificate imported; the app registered; the CA trusted on this PC; the project created). Found: the share's
  ACL refuses the container's user (fixed by hand: the four mounted folders owned by uid 1000, Linux mode); a lock that
  cannot be created crashes the app into a restart loop (U10 defect, to fix); Windows PowerShell drops an unquoted `--`.
- **Retest** (research-findings): from the authorize link with no SSO Server session, the sign-in **loops for every
  account**, SSO Server logs nothing and the app receives no callback; **with an SSO Server session first it completes**
  (plain, after the app's cookie is deleted, deep link). Ruled out: SSO Server version (3.0.7), DSM's iframe setting,
  account privileges. Web search: no confirmed fix; one unresolved report of the same symptom.
- **Owner**: *"yea lets do A"*: keep SSO Server; the app shows *sign in at the provider first, then Continue* when the
  optional `OIDC_PROVIDER_PORTAL` is set (**BR-89.6 added**). Correction given to the owner with the decision: the app
  cannot detect the provider's session, so the page appears on every sign-in the app needs, not only when SSO Server's
  session has ended (one click when it has not). Rejected: B (a DSM setting; none found), C (a provider in a container).
  Built as Step 10a, with the lock fix.

## 2026-10-25 — U11 Step 10a: the workaround works on Machine 2

- **Owner**, after rebuilding the project with `candidate-u11-signin-2` and `OIDC_PROVIDER_PORTAL`: *"the sign in page
  displayed, sso opened and allowed me to sign in using companion, and the link to the app also worked"*. With no SSO
  Server session, the case that looped now completes through the page. Recorded in research-findings. Part A done;
  Part B next. The branch is not yet pushed (waits for the owner's go-ahead).

## 2026-10-25 — U11 Code Generation Part B done

- **Owner**: *"lets do part b and then do the walks so we can deploy a complete tested solution"*; earlier the same
  day, the documents first (*"we should have all the required artifacts for others looking at the project to see
  the new deployment scenario alongside the original localhost scenario"*), so Step 15 moved ahead of Steps 11–14.
- Built: sign-out and sign out everywhere; live connections closed with 4401 at session end; the *Signed out* state
  and Settings → Access (looked at in light and dark; the notice was moved and its link made readable); the WAL
  read-back (`WalRefused` before any write); Diagnostics' *Access*, *WAL* and *Table counts and rules hash* rows and
  the report's `fingerprint`; `compareCorpora` (PBT-98) and `npm run corpus:compare`; structural guards; a
  secrets-in-output test, which **found the sign-in redirect's body repeating `state` and `nonce`** (fixed).
  `docs/INSTALL-SERVER.md` gained N7 (moving your history: the trial, the exit test, the move).
- `npm run verify` green; PBT-91…PBT-100 registered. Candidate `spotify-companion:candidate-u11` run isolated.
- Next: Build & Test (the walks, the exit test, the move), then the release. Pull requests wait for the owner.

## 2026-10-25 — U11 Build & Test: local mode checked on the verification install

- **Owner**: walk scope *"Reuse CA and DSM setup"* (the server walk covers N4–N6 in a fresh folder); local check
  *"Yes, run it"*.
- `npm run verify:up -- --candidate` (placeholder Spotify config, hourly poll: no Spotify traffic, the live
  credentials never copied): `/api/health` 200; every `/auth/*` 404; a wrong Host 403; a cross-site save 403;
  Diagnostics *Access* "Local only", *WAL* ok, the corpus row and the report's fingerprint present.
  `npm run verify:down`: removed, and **the live deployment proved unchanged** (container, start time, restart
  count, image, health; no tracked file changed).
- **Found reading the exit test against the guide**: a restore brings the database only, so the rules hash would
  always differ on a new server. N7 now brings the rules file (Download rules → Upload rules…) before comparing, and
  says the old machine must run this release first (its Diagnostics needs the fingerprint).

## 2026-10-27 — U11 Build & Test: server walk, attempt 1 (stopped at N4 to fix the guide)

- A separate Claude Code session walked `docs/INSTALL-SERVER.md` N4–N6 cold, with the owner (CA and DSM setup
  reused). **Owner**: stop and fix, then restart for a clean run. Its findings, all fixed:
  1. `setup --server` pointed at *"docs/INSTALL-APP.md, server part"* (there is none) and listed *register the app*,
     already done in N2: the message now names `docs/INSTALL-SERVER.md`, N4, and the N4 order.
  2. N4's Expected said *"the four files"* over a table of five: it now names all five.
  3. `musicbrainz.json` already exists after `setup`: N4 now says to edit it; the example file's `_comment` (*"Copy to
     musicbrainz.json"*) was stale in an install and now says where the file lives.
  4. *"No `<placeholder>` left"* could not be met (comments mention them) and `OIDC_PROVIDER_PORTAL` ships commented:
     N4 now says *on a setting line*, and how to uncomment it (the template's comment too).
  5. Where `<name>` and `<LAN address>` come from was never said, and N2's hand-back did not ask for the subject: N4
     has a *From* column; N1's and N2's boxes ask for them.
  6. N4 put the client secret and the TLS key in place with no 👤 box, though the agent rules forbid an agent to
     handle them: N4 has a box for them (the agent copies only the two public files).
  7. *"On your PC … or on the server itself"* left the agent without a shell on the server unsure: N4 is on the PC;
     N5 now starts by copying the folder over, with the Synology permissions as a 👤 box.
  The `image:` line (the walk's candidate tag) is a side effect of an unreleased build, not a guide gap; N4 now says to
  leave it, because `setup` writes its own version.

## 2026-10-27 — U11 Build & Test: server walk, attempt 2 (N4–N6 completed)

- A new cold session walked N4–N6 with the owner, against `candidate-u11` (rebuilt after attempt 1), CA and DSM setup
  reused. **The sign-in completed**: the app's log, `[access] sign-in completed for "<the dedicated account>"; session
  ends …`, exactly the 7-day `SESSION_LIFETIME`. The walker changed no repository file.
- Findings, all fixed in `docs/INSTALL-SERVER.md` (the N5 check re-measured against the walk's deployment: `302 …
  /auth/sign-in?return=%2F`; `401` without the header; exit 35 without `--ssl-no-revoke`):
  1. (owner) What `<name>` and `<LAN address>` are: now defined once, near the top; the provider and the app share
     the server's name; the CA is files, not a server.
  2. (owner) Why the issuer is asked for and how to find it: N2 explains it and gives the Synology form,
     `https://<name>:9443/webman/sso`.
  3. (owner) Where the client secret is: N2's box says the secret shown beside the Application ID, to keep it in a
     password manager, and that a new one can be generated; N4's box points back to it.
  4. N4 never said to create the folder or `cd` into it (`${PWD}`): it does now.
  5. N4's *"Leave the image: line as it is"* was wrong for a test build (`setup` writes the image's own version,
     beta.9 until the release bumps it): now says so, with the exception.
  6. N4's table named settings, not the text to find: it now gives both.
  7. N5's Synology list said *"instead of 2"* but replaced 1 and 2: now says so.
  8. Container Manager shows the newest log line first, and *"the first lines"* were Spotify errors: N5 names the
     three lines to send and says where they are.
  9. The log shows the MusicBrainz contact address: N5 says so and that it may be left out.
  10. How an agent checks *"goes to the sign-in"*: N5 gives the `curl.exe` command and its expected output.
  11. N6 did not ask for the app's `[access] sign-in` line, nor say which log: it does now.
- Outside the guide: the CA key still on G: (acceptable only if G: is kept unplugged: the owner's call); the candidate
  reports `1.0.0-beta.9` until the release raises the version.

- **Owner**, the two browser checks the walker could not make: after *Continue* the app's page appears, and Settings →
  Access shows who is signed in, when the session ends, *Sign out* and *Sign out everywhere*: *"verified"*. N4–N6
  of the server walk are complete.

## 2026-10-27 — U11: the move now, on the test build, with the same Spotify credentials (owner)

- **Owner**: *"we've not added the spotify credentials and we've not restored the database to the synology
  deployment"*, then: *"we're OK transferring the same credentials to the synology version (we'll shut down the local
  version once the server deployment is running... with a few minutes of overlap)"*. This **amends FD plan Q2 = A**
  (a separate Spotify registration for the server) for the move: one registration, moved with the history; the
  overlap is minutes, not a trial. Owner's basis: both installs have shared one quota before, and it caused trouble
  only after a long period.
- Surfaced with the decision: if Spotify rotates the refresh token on one install's refresh, the other's copy may
  fail (*Failed to get access token*), fixed by signing in again; plays this PC records between the backup and its
  shutdown are recovered by restarting the server once (its startup backfill reads the last 50 plays).
- The exit test runs without a release: the old side's fingerprint is the backup archive's own `manifest.json`
  counts (exactly what is restored) and the live rules file's SHA-256; the new side is the server's Diagnostics
  fingerprint right after the restore.
- **Corrected while moving**: N7 said *"A backup holds the history only"* (written without checking). Measured: the
  archive holds `history.db`, `manifest.json` and `rules.json` (its hash equals the live rules file's), and *Restore
  backup* replaces the rules only when *Also replace my rules with the backup's* is ticked (U7, BR-59.2). N7 now says
  to tick it; the download/upload of rules stays as the fallback.
- Exit-test baseline, from the backup's manifest (`spotify-backup-20261028T004701Z`, schema v8): 12 tables, counts
  recorded in the comparison; the rules file's SHA-256 `49cca69b…`.

## 2026-10-28 — U11 exit test, attempt 1: FAIL (label tables grew); owner chooses option A

- Compared the backup's manifest (old side) with the server's Diagnostics fingerprint taken right after *Restore
  backup* (rules replaced, no Spotify credentials): `play` 1639 = 1639, `observation` 96088 = 96088, every other
  history table equal, the rules hash equal; **`label_candidate` +1, `label_resolution` +12, `label_signal_vote` +2**.
  By BR-98.2's rule: **fail**, and nothing goes on.
- Likely cause (inference, not yet measured): the server's MusicBrainz label backfill ran on the first start after the
  restore (Diagnostics: *backfill running*); it needs no Spotify credentials, so BR-98.3's premise (nothing writes
  before the credentials) does not hold for the label tables.
- **Owner**: *"A"*: prove it, then fix the procedure. Run the label lookups off (`LABELS_ENABLED: "false"`) on the
  server, restore the same backup again, compare again; on a pass, turn them back on and continue. N7 will say to
  pause label lookups during the test. Rejected: B (compare only the irreplaceable tables: weaker, needs a BR-98
  amendment), C (accept a failed test on the evidence).

## 2026-10-28 — U11 exit test, attempt 2: PASS (label lookups off); the cause of attempt 1 measured

- Server with `LABELS_ENABLED: "false"` (log: *Labels: DISABLED*), the same backup restored again with *Also replace
  my rules*, no Spotify credentials. `npm run corpus:compare` (old side: the backup's manifest counts and the live
  rules file's SHA-256; new side: the server's Diagnostics fingerprint after the restore): **✓ pass**, all 12 tables
  equal (`play` 1639, `observation` 96088, `label_*` now equal too), the rules hash equal.
- With only the label lookups changed between the two attempts, attempt 1's extra `label_*` rows are **measured** to
  come from the MusicBrainz backfill on the first start after a restore. N7 gets the step (label lookups off during
  the test, then back on).
- Side issue, not the app's: Edge showed *Not secure* (*"Active content with certificate errors"*) with a valid
  certificate: a certificate warning clicked through earlier in the setup, remembered until Edge fully restarted.
  Cleared by restarting Edge; the automated Chrome found both pages fully HTTPS and secure.

## 2026-10-28 — U11: the move done; release 1.0.0-beta.10 prepared

- **Owner**: *"everything appears to be working as expected and the app is pulling the full listening history... so I
  think we're ready to release."* Measured here: this PC's `spotify-companion` container no longer exists (stopped and
  removed); Machine 2 is the only recorder.
- Found preparing the release: `npm run release -- --apply` would start this PC's container (`docker compose up -d`)
  and so a second recorder. Added `--no-deploy`: build, then health on the throwaway verification install
  (`verify:up`/`verify:down`, which prove the live setup here unchanged), then the tag; nothing started from
  `compose.yaml`. `CLAUDE.md` and CONTRIBUTING now say the deployment is Machine 2 and this PC's container stays
  stopped.
- Version `1.0.0-beta.10` (package.json, the four compose tags, INSTALL-APP, INSTALL-SERVER's `<version>`, README).
  N7 gained the measured *pause label lookups* step.

## 2026-10-28 — 1.0.0-beta.10 released and live on Machine 2

- PR #32 merged by the owner. `npm run release -- --apply --no-deploy` on `main`: verify green, image built, healthy
  on the verification install (live setup proved unchanged), tagged `v1.0.0-beta.10`; nothing started on this PC.
- **Owner** pushed the tag; CI's publish run succeeded; the image is pullable anonymously. **Owner** moved Machine 2's
  `image:` line to `ghcr.io/kuhndj67/spotify-companion:1.0.0-beta.10` and rebuilt: *"App is back up and running and no
  issues are apparent."* The server answers.
- Still to do: the GitHub Release (notes drafted); Step 17, the restricted deploy path, after which U11 closes
  (Infrastructure plan Q9 = A).
- **Owner**: *"go ahead with 1 and 2"*: the GitHub Release `v1.0.0-beta.10` published as a pre-release with the drafted
  notes (https://github.com/kuhndj67/spotify-companion/releases/tag/v1.0.0-beta.10). The owner has removed the
  removable drive holding the CA key (kept offline, IN-U11-5).

## 2026-10-29T13:00:00Z — Spotify quota lockout again, Machine 2 alone; request-budget round opened

- **Owner**: *"spotify is limiting the app again after it was running overnight (with no music playing)… now only one
  version of the app appears to be running."* Checked here: this PC's old `spotify-now-playing` container exited 10 days
  ago and no app process runs, so Machine 2 was the only caller.
- **Counted from the code, not measured live**: one poll = one `GET /me/player` (pinned connector `6065ce5c`,
  `getNowPlaying`); at 3 s that is ~1,200 requests an hour whether or not anything plays. Nothing slows it while idle.
- **Owner** stopped Machine 2's container, then: *"measure and see if we can determine when it will unlock"*. One token
  refresh (no new refresh token returned; nothing written) and one `GET /me/player/currently-playing` from this PC at
  12:55:17Z: `429`, `QUOTA_EXCEEDED`, `Retry-After: 5923` → unlock ≈ **14:34:00Z**. The 10-23 lockout's also ended at
  ≈ :34:03 (22:34Z): two points consistent with fixed reset times, not established.
- **Corrected** CONTRIBUTING.md, which described the limit only as Spotify's rolling 30-second windows; both measured
  lockouts were the hours-long `QUOTA_EXCEEDED` quota.
- **Owner**: *"continue"* → the round opened: Requirements Questions 37–39 (idle polling; #29 reason and wait; #30
  pause) and Units Question 9 (placement). Nothing built. Branch `spotify-request-budget`, stacked on PR #33 because both
  append here.

## 2026-10-30 — The poll baseline moves to 5 s; state-sensitive polling filed as #35

- **Owner** answered Requirements Question 37 with X: a **5 s** baseline now, and a work item for a state-sensitive
  routine (30 s when idle or when no browser is connected; 5 s when a browser is connected and something plays).
- **Done**: `POLL_INTERVAL_MS` 3000 → 5000 in `compose.yaml`, `compose.app.yaml`, `compose.server.yaml` and the
  `src/config.ts` default. Recording at 5 s is inside what the classifier's property tests already generate (1, 3, 5 s).
- ⚠️ **Found, not measured**: skip confirmation reads the latest poll snapshot 3 s after the skip
  (`SKIP_CONFIRMATION_GRACE_MS`), so it relied on a 3 s poll always landing inside the grace. At 5 s the snapshot can
  still predate the skip; inferred, if poll timing is uniform: ~40% of skips record `unconfirmed`. Safety unchanged
  (unconfirmed counts as landed, P-30); the indicator and the attempt rows would be wrong. Not changed: the grace is a
  safety-adjacent constant; surfaced to the owner.
- **A positive control went inert**: `serverTemplate.test.ts` planted its difference by replacing the literal
  `POLL_INTERVAL_MS: 3000`; after the change the replace matched nothing. Now it plants against any value and asserts
  the plant changed the text. `npm run verify` green.
- **Filed** issue #35 (owner direction), linked to W-7, #29 and #30, with the points for its requirements round: the
  no-client-while-playing case (data quality, rule latency, skip confirmation), what counts as connected, idle
  detection, and measuring it.
- **Owner** on the skip-confirmation effect: *"A - accept for now"*: the 3 s grace stays; at 5 s some skips that
  landed may record `unconfirmed` (~40% inferred, not measured). Revisit with #35, or if the unconfirmed rate is
  measured and misleads.

## 2026-12-16 — Lockouts continue at 5 s; the request-budget round answered: U12 Spotify Request Budget

- **Owner**: *"The site has been running for a while, I've not noted any bugs but we do still have the issue of Spotify
  locking us out if we let the site keep pinging their servers (even with the longer timeouts). I think the easiest way
  to address this short term is to add the ability to stop/start the spotify connection (right now I have to stop the
  whole container)"*. Not measured here: no lockout was probed this time; the report is the owner's.
- Answers given in a question prompt (scope, how a pause ends, where the control goes, placement):
  - **Requirements Question 38 = A**: *"Pause + Q38 together"*.
  - **Requirements Question 39 = X**: build the pause (my recommendation was to defer it). How it ends: *"So if the
    connection gets shut down by spotify then we should use the timer (though the manual button should be able to
    override)."* The control goes in the **Spotify indicator's pop-up** (recommended option).
  - **Units Question 9 = A**: **U12 Spotify Request Budget**, built next, alongside U11's Step 17; Team Operations
    **U12 → U13** (`unit-of-work.md`, the dependency matrix, the execution plan, NFR-35…39 and the §5.1 pointer in
    `requirements.md`). Earlier records keep "U12" for Team Operations.
- **Drafted, not ratified**: `requirements.md` §3.11, **FR-83** (manual pause through one gate, with a structural test
  that must catch a planted bypass), **FR-84** (a refusal reads the reason once, then waits until `Retry-After`; the
  button overrides), **FR-85** (a pause recorded as a gap in observation; added by me as a consequence of FR-83, for
  the owner to accept or strike).
- ⚠️ **Interpretations to confirm**: "override" read as both *Resume now* during Spotify's wait and *Pause* staying on
  after it. **Not answered**: whether a manual pause survives a restart, so **Question 40** was added (recommended A,
  kept in `state/`).
- Checked in the code while drafting: catch-up plays already carry the `not-observed` outcome
  (`src/history/playStats.ts`), and the label sweep calls Spotify (`src/musicbrainz/LabelBackfillJob.ts`), so it is
  one of the callers the gate must cover. Nothing built.

## 2026-12-16 — FR-83…85 ratified (Question 40 = A); U12 Functional Design plan written

- **Owner**: *"yes, approve all three and start U12 design"*: Question 40 = **A** (a manual pause and Spotify's wait
  survive a restart, in `state/`); the two-way reading of "override" confirmed; **FR-83…85 ratified**, FR-85 kept.
- **U12 Functional Design started**: `construction/plans/u12-functional-design-plan.md`, Q1–Q12 open;
  `construction/u12-spotify-request-budget/HANDOFF.md` created.
- **Read from the code, not measured**: nine paths reach Spotify through three doors (the connector, which refreshes
  its own token inside the poll; `SpotifyWebApiClient`; the skip's own `fetch`). The Diagnostics dialog makes about
  four Spotify requests each time it runs.
- ⚠️ **Defect found**: `toPlaybackSample` maps an error snapshot to `null`, which the observer reads as nothing
  playing, so a lockout closed the play in progress as `playback-stopped`/`pause-idle` (`src/server.ts:584`,
  `src/history/PlayObserver.ts:145–150`). Rows affected **not counted**; plan Q4.
- The refusal body's JSON shape was never recorded (the probes printed status, `Retry-After` and the reason only):
  FR-84's parser has no real fixture until the next lockout.

## 2026-12-17 — U12 FD plan answered (Q1–Q12 all A); Functional Design written; Q4 measured

- **Owner**: *"accept all twelve recommendations and write the design"*.
- **Measured (Q4)**, read-only on a copy of `data/history.db` in the session scratchpad (`data/` only read): 1,495
  live plays 2026-08-26 … 2026-10-24, 99 closed `playback-stopped`/`pause-idle`. **No play ended inside the known
  lockout windows** on this machine (2026-10-22 ~22:00Z; 2026-10-23 13:40Z onwards; 20:50–21:10Z). **3 rows** (ids 663,
  1102, 1317) match one missed poll: closed `playback-stopped` with the last sample playing, the same track continuing
  6 s later with progress 6 s on; all `unknown`. Whether those were error ticks or a transient empty answer cannot be
  told from the database. Machine 2's history since 2026-10-28 is **not measured**. No row changed.
- **Found while designing**: skipping error ticks alone is not enough. The classifier credits listened time across a
  gap (bounded by wall time), but a track change after a long unobserved run would close on `track-change` and could
  be classified `skipped`. Hence BR-107.3: a run of non-samples over **15 s** (proposed, for the owner) closes the
  play `observation-lost`, and such runs are recorded as gaps (BR-108).
- **Written**: `construction/u12-spotify-request-budget/functional-design/` (business-logic-model, business-rules
  BR-100…111, domain-entities, frontend-components); **US-35** in `stories.md` (FR-83…85). Awaiting approval.

## 2026-12-17 — U12 Functional Design approved; NFR Design plan written

- **Owner**: *"approve the design and the 15 s bound, continue to NFR"*. FD ✅ approved; BR-107.3's 15 s bound
  confirmed (the ⚖️ marks replaced).
- NFR Requirements **skipped**, as for U1–U11. NFR Design plan: `construction/plans/u12-nfr-design-plan.md`, Q1–Q4
  open. Allocates P-102…, LC-97…, PBT-101… (checked unused).
- Measured for the plan: the two Spotify API hosts appear in code only in the two door files
  (`open.spotify.com` in the MusicBrainz client is a parameter sent to MusicBrainz). **Measured** (Node 22.17, this machine): `setTimeout(fn, 2**31)` printed `TimeoutOverflowWarning` and fired after 2 ms, so the wait is computed from the clock on
  each tick rather than held in a timer.

## 2026-12-17 — U12 NFR Design written (Q1–Q4 all A)

- **Owner**: *"accept all four recommendations and write the NFR design"*: Q1 = A (source scan plus a test per door),
  Q2 = A (gaps in the history database, migration 9), Q3 = A (suite, then `:3011` by hand, then the live lockout),
  Q4 = A (the 15 s bound and the other values as constants).
- **Written**: `nfr-design/nfr-design-patterns.md` (P-102…P-111), `nfr-design/logical-components.md` (LC-97…LC-109,
  PBT-101…PBT-110). No new dependency.
- **Found while writing**: `isRateLimited` matches *rate limit* or *429* anywhere in a text, so a denial whose
  message carried Spotify's free-text reason could be read as a refusal. The design keeps the reason in a field and
  the message a fixed sentence per mode (P-104, PBT-108). Checked in code: the backup verifier derives known tables
  from the migrations (`src/backup/verifier.ts`), so migration 9 needs no verifier change.
- Awaiting approval.

## 2026-12-17 — U12 NFR Design approved; Infrastructure Design plan written

- **Owner**: *"approve the NFR design and continue to infrastructure design"*.
- **Infrastructure Design plan**: `construction/plans/u12-infrastructure-design-plan.md`, Q1 open (rehearse the first
  start on `:3011` with Machine 2's data, recommended). No compose change: `spotify-connection.json`'s path derives from
  `AUTOMATION_STATE_PATH`'s folder (U10 precedent), so existing installs need no new variable.
- **Measured** (a copy of the local fallback database in the scratchpad; `data/` only read): with migration 9's table
  and `schema_version` row planted, today's schema-8 code ran `migrate()` → `{"from":9,"to":9,"applied":[]}` and read
  all 1,639 plays. A rollback to `beta.10` therefore runs, but ignores a pause and records no gaps; the release notes
  will say so.

## 2026-12-18 — U12 Infrastructure Design written (Q1 = A)

- **Owner**: *"rehearse on :3011 with a Machine 2 backup, write the infrastructure design"*.
- **Written**: `infrastructure-design/infrastructure-design.md` (IN-U12-1…6) and `deployment-architecture.md`.
- **Decided in writing, for review**: the rehearsal uses `verify:up`'s placeholder credentials with `--poll-ms 5000`,
  not `--probe-credentials`. Read in `scripts/verify-install.mjs`: the default install gets a placeholder config and an
  hourly poll; real credentials would poll on Machine 2's Spotify app registration and spend its quota; an hourly poll
  would make "nothing sent while paused" trivially true. The denial counts (BR-111) make it an observation instead.
- The Machine 2 archive is the owner's step, at Build & Test. Awaiting approval.

## 2026-12-18 — U12 Infrastructure Design approved; Code Generation plan written; a wrong claim corrected

- **Owner**: *"approve the infrastructure design and continue to code generation"*.
- ⚠️ **Correction.** The 2026-12-16 entry's heading (*"Lockouts continue at 5 s"*) and my note in the Units Question 9
  answer (*"Machine 2 has polled at 5 s since 2026-10-30"*) were **written without checking and are wrong**.
  Measured now: the 5 s change (`157b07c`) exists only on `spotify-request-budget`, which has **never been pushed**;
  at tag `v1.0.0-beta.10`, `compose.server.yaml` sets `POLL_INTERVAL_MS: 3000` and `src/config.ts` defaults to `3000`.
  So Machine 2 polls at **3 s** unless its compose file was edited by hand (not known here). The owner's *"even with
  the longer timeouts"* may refer to that belief or to NFR-17's backoff. Corrected in `unit-of-work-plan.md`,
  `unit-of-work.md` and `requirements.md` §3.11 (this log keeps the wrong heading; it is append-only).
- **Code Generation plan** (Part 1): `construction/plans/u12-code-generation-plan.md`, 16 steps, Q1 (branch: push the
  design branch as a pull request first, recommended) and Q2 (the owner sets `POLL_INTERVAL_MS: 5000` on Machine 2 by
  hand now, recommended). Awaiting approval.

## 2026-12-18 — U12 Code Generation plan approved (Q1 = A, Q2 = A); design branch pushed

- **Owner**: *"approve the plan, push the branch and open the PR and increase the interval when no listener is active.
  by 2000ms. You should be able to find the current interval on the docker share (U:/)"*.
- Q1 = A: `spotify-request-budget` pushed and its pull request opened (design + the 5 s default); code follows on
  `u12-code-generation` from `main` after the owner merges.
- Q2 = A: read as raising Machine 2's `POLL_INTERVAL_MS` by 2000 ms (3000 → 5000), applied when nobody is listening.
  The owner directed the edit on the share; the result is logged below when done.

## 2026-12-18 — Re-correction: Machine 2's compose file already says 5 s; Q2 held for the owner

- PR #36 opened (`spotify-request-budget` → `main`).
- **Read over the share** (`U:/companion-server/compose.yaml`, read only): `image: …:1.0.0-beta.10`,
  `POLL_INTERVAL_MS: 5000`, file modified 2026-10-30 20:54. The owner had set 5 s by hand. So the original note (5 s)
  was right about the configuration and today's correction (3 s) was wrong about Machine 2; it was right only about
  the release's default. Whether the running container was recreated after the edit (a compose change needs a
  recreate, not a restart) is **not visible** from the share. Records re-corrected.
- **Q2 not applied.** The owner asked to *"increase the interval … by 2000ms"* from the current value, which is 5000,
  so 7000. Held for confirmation because (a) *"when no listener is active"* reads either as *when to apply it* or as
  *a separate interval only while idle* (#35, not in U12), and (b) 7 s is outside the poll intervals the classifier's
  property tests generate (1, 3, 5 s, per the 2026-10-30 entry), and skip confirmation's 3 s grace would leave more
  skips `unconfirmed` (~57% at 7 s, inferred the same way as the ~40% at 5 s, not measured). Nothing on the share was
  changed.

## 2026-12-18 — Machine 2 poll set to 7 s on the share; U11 Step 17 reopened: request file + DSM task

- **Owner**: *"I need to manually rebuild the project before it's picked up... but you can update the share to make
  that task trivial."* Read as Q2's option (a). **Done**: Machine 2's `compose.yaml` over the share, one line,
  `POLL_INTERVAL_MS: 5000` → `7000` (diff checked: the only change; the original kept in the session scratchpad). It
  takes effect at the owner's next rebuild. ⚠️ 7 s is outside the classifier's tested poll intervals (1, 3, 5 s) and
  leaves more skips `unconfirmed` (~57%, inferred); raised to the owner before the edit.
- **Measured** (unauthenticated or read-only, from this PC): SSH 222 and DSM 5000/5001 answer; DSM lists
  `SYNO.Docker.Project` and `SYNO.Core.TaskScheduler`. The app's port **3443 is closed** on Machine 2's LAN address;
  `history.db` last written 2026-12-16 11:25 local; **no `history.db.lock`** (held while running, deleted on an orderly
  stop). So the app is very probably **stopped** since 2026-12-16 (the owner stopped it for the lockout), although the
  owner believed it running. Not confirmed from inside.
- ⚠️ **Security-posture fact, surfaced**: this PC's share access reads and writes the whole project folder on Machine 2,
  including `compose.yaml` and `secrets/app/` (Spotify credentials, session key, OIDC client secret, TLS key). File
  names were listed; no secret was opened. Anything running as the owner here can change what the next rebuild runs.
- **Owner, on a deploy pipeline** (start, stop, rebuild, status, logs): chose **a request file on the share, executed
  by a root task in DSM Task Scheduler** (recommended) over the October design (SSH forced command, IN-U11-8, never
  built: non-administrator SSH on DSM still unverified) and over the DSM Web API (would put a DSM administrator
  credential on this PC). And **keep the share, with an integrity check**: the root script refuses a `compose.yaml`
  that differs from a root-owned reference outside the lines it may change.
- This **amends U11's approved Infrastructure Design (IN-U11-8) and BR-99**: the amendment is written for approval
  after a read-only probe. The probe script is given to the owner to paste into a one-time root task; it is **not**
  stored on the share, because a root task running a file this PC can write would give anything on this PC root on
  Machine 2. Branch `u11-deploy-path`, stacked on `spotify-request-budget` (PR #36), as both append here.

## 2026-12-18 — Machine 2 probe results; IN-U11-8 and BR-99 amendment written

- **Owner**: *"scheduled tasks can run down to 'every minute', Probe has been run."*
- **Measured** (the read-only probe, run once as root from Task Scheduler; output read over the share and deleted):
  DSM 7.2.2-72806 Update 11; `docker` 24.0.2 (API 1.43); Compose v2.20.1 as `docker compose` and `docker-compose`;
  container `spotify-companion` **`Exited (0) 2 days ago`** on `…:1.0.0-beta.10` (confirms the app is stopped);
  Compose labels: project `spotify-companion`, working directory and file in the project folder (the project
  Container Manager shows); the project folder is owned by the owner's DSM administrator account with ACLs.
- ⚠️ **The running container had `POLL_INTERVAL_MS=3000`.** The owner's 2026-10-30 edit to 5000 was never applied (no
  rebuild after it). So Machine 2 polled at **3 s** throughout, including the lockouts; this morning's correction was
  right about the running app, and the "re-correction" was right only about the file. The 7 s now in the file applies
  at the next recreate.
- **Written for approval**: BR-99 amended (one-line requests: `status`, `logs`, `stop`, `start`, `recreate`,
  `deploy <version>`; the compose check against a root-only reference; in-place edits keep the owner's ACL; one at a
  time; health reported; an agent changes the live deployment only when the owner asks) and IN-U11-8 amended (drop
  folder, a root task every minute with its script pasted into DSM, the reference in a root-only `@` folder, an
  unscheduled *accept compose* task, `npm run deploy:remote`). The first approved texts are kept in `<details>`.

## 2026-12-18 — IN-U11-8 / BR-99 amendment approved; the deploy path built

- **Owner**: *"approve the amendment and build the pipeline"*.
- **Built** on `u11-deploy-path`: `scripts/machine2/deploy-task.sh` (the root task, pasted into DSM: `parse_request`,
  the compose check, the six verbs, result and history files, a lock in the root-only folder, no symlink followed or
  written through, a refused request never echoed), `scripts/machine2/accept-compose.sh` (unscheduled, run by the
  owner), `scripts/remote-deploy.mjs` / `npm run deploy:remote` (`--plan` is smoke's safe mode), INSTALL-SERVER **N8**,
  a CLAUDE.md command line.
- **Tests**: `test/deployTask.test.ts`, 15, through `sh` with a recording fake `docker`: every accepted request form
  and 27 refused ones; compose differences (an added root mount, a changed port binding, a removed line, an appended
  `privileged`, another image, `latest`, poll values out of range or quoted); whole runs (status; refusal; deploy
  rewriting only the image line in place and accepting the reference; tampered compose refused for start, recreate
  and deploy with nothing started; recreate with `--force-recreate`; no reference; the lock; planted symlinks).
  **Positive controls run**: the compose check disabled → 2 failures; the character check removed → 1 failure; the
  awk equality always true → 2 failures; each restored byte-identical. `npm run verify` green (2,007 pass).
- Changed while building: the drop folder is created over the share, not by the root task (a root-created folder may
  not be writable over the share; DSM ACL inheritance unverified); the compose comparison uses `awk` only, since
  `cmp` on DSM is unverified. **Not yet verified on Machine 2**: the whole task (first run), whether the `@` folder is
  hidden from the share and survives a DSM update.

## 2026-12-18 — DSM's script box holds 8,192 characters; the deploy task trimmed to fit

- **Owner**, pasting `deploy-task.sh` into Task Scheduler: *"some of your settings are invalid" "Maximum length of this
  field is 8192"*. Measured: the file was 10,838 characters; its code alone 7,142.
- **Changed**: the long comments removed from `deploy-task.sh` (their content is in BR-99, IN-U11-8 and INSTALL-SERVER
  N8); a 4-line ASCII header kept. Now **7,570 characters, ASCII, 190 lines** (7,760 even if each line break counted
  twice). `accept-compose.sh` lost a non-ASCII warning sign. Code unchanged; tests unchanged and green.
- **Guard added**: `test/deployTask.test.ts` fails if either script exceeds 7,800 characters, contains non-ASCII, or
  would exceed 8,192 with CRLF line breaks; positive control included. It caught the warning sign in
  `accept-compose.sh` on its first run.

## 2026-12-18 — First runs on Machine 2; one shared result file read stale over SMB; answers now per request

- **Owner**: both DSM tasks created; *accept compose* run. First `status` answered at 19:07:01Z: container `exited`,
  last health `unhealthy`, image `1.0.0-beta.10`, `poll_ms=3000`. `logs` answered at 19:15:02Z (last lines: several
  restarts by SIGTERM, two `503 Turnstile Unavailable` from Spotify on startup). `/volume1/@companion-deploy` is not
  visible over the share (`ls` from this PC: no such file).
- **Found**: the task answered every request within a minute, but the helper never saw the answers. Measured: while
  one process here polled `deploy/result` every 5 s, every process on this PC (fresh `node`) read the previous answer
  for minutes after the NAS replaced the file (19:27:42–19:29:23, answer written 19:28:02). Once, with the request
  written by another program, a poller did see the change within 15 s, so it is intermittent; the mechanism (SMB
  handle or lease caching against a file replaced locally on the NAS) is **inferred, not measured**.
- **Changed**: the task writes each answer to `deploy/result.<id>` (a name this PC has never opened), plain
  `deploy/result` only when no id could be read, and sweeps `result.*` regular files older than a day. The helper
  waits for `result.<id>`, prints it and deletes it. BR-99.5, IN-U11-8 and INSTALL-SERVER N8 updated. The script is
  7,766 characters: the owner pastes it again.
- **Tests**: one added (answer in `result.<id>`, nothing in `result`, a day-old answer swept, a recent one kept).
  **Positive controls run**: sweep removed → 1 failure; the shared name restored → 6 failures; restored
  byte-identical. `npm run verify` green (2,011 pass, 1 skipped: symlinks on Windows). **Not yet verified**: that the
  new naming is read fresh on this PC (after the re-paste).
- **Verified after the re-paste** (19:40:18Z): `npm run deploy:remote -- status` was answered at 19:41:01Z and printed
  by the helper at 19:41:03Z, exit 0; `result.<id>` deleted after printing. The old shared `result` file is left over
  from the previous version and is harmless.

## 2026-12-18 — U12 Code Generation done (Steps 1–16)

- **Owner**: *"start U12 code generation"*, then *"continue with Part C"*, *"continue with Part D"*, *"continue with Part
  E"*. All 16 steps built on `u12-code-generation`, one commit each, `npm run verify` green after each (last: 2,167
  pass, 0 fail, 0 cancelled, 1 skipped). Every guard seen to fail on a planted mutation; the per-step counts and the
  one equivalent mutant are in the plan.
- **Decided in the work, within the approved design** (each recorded in the plan with its reason): a mode change
  re-times the next tick to one base interval after the last request (never sooner), not "at once" for closed modes
  (indistinguishable below the timer tick, so the simpler rule); paused ticks are no poll and no request in the
  metrics; Diagnostics' `getNowPlaying` has its own purpose so it cannot spend the trial; times in the indicator are
  the reader's local time via a marked ISO instant, Diagnostics and the route stay UTC; a mode change re-broadcasts the
  held snapshot so a click repaints at once.
- **Found by hand on the `:3011` candidate** (placeholder credentials): the main panel read *Nothing playing* while
  paused; keyboard focus was lost on every tick. Both fixed and re-checked; `verify:down` proved the live container
  unchanged each time.
- **Not decided, for the owner**: the label sweep's ISRC recovery never stores what it fetches (pre-existing; repeats up
  to 25 Spotify requests per sweep); a start in a closed mode leaves the liked set unloaded until the label interval.
- `1.0.0-beta.11` set; release notes drafted (code summary). No push, no tag, no release. Machine 2 unchanged
  (`beta.10`, running at 7 s).


## 2026-12-18 — U12 Build & Test: Q4 on Machine 2's history, and the `:3011` rehearsal

- **Owner**: *"push the branch and open the PR"* (PR #38, every check green), merged #38, then *"merged #38, start Build
  & Test"* and *"backup is at D:\Software\spotify-backups\"* (a Machine 2 **Create backup** archive, kept outside the
  repository).
- **Q4, measured read-only on a scratchpad copy** (SHA-256 matched the manifest; the query first reproduced the local
  result as a control): 2,032 live plays; **7** match one missed poll (663, 1102, 1317, and 1817, 1826, 1844 on
  2026-11-13, 1919 on 2026-11-19), all `unknown`. No row changed. Machine 2's lockout times were not given, so no window
  count was made.
- **Rehearsal** (IN-U12-4, IN-U12-5; placeholder credentials, `--poll-ms 5000`): the archive restored through `:3011`'s
  own *Restore backup*; before-change backup (migration 8→9) kept and verified; schema 9; 2,251 plays and 2,548
  decisions, equal. Hand checks passed. Exception: the catch-up and the gap closing after Resume, which need a real
  answer and wait for the live acceptance. Diagnostics' Web API steps were seen as skip only with a fake but complete
  credentials file, copied back before resuming. `verify:down` proved the live deployment unchanged.
- **Found**: IN-U12-4 step 3's reason for the 5 s poll is wrong. A paused poll loop knocks at no door, so denials come
  from the other callers. The code follows the approved FD; the sentence is not changed, for the owner. Two minor,
  pre-existing display items (summary §5.3).
- **Not done**: the release (IN-U12-6) waits for the owner's go-ahead. Machine 2 unchanged.
- **Release** (owner: *"push the branch and open the PR, then run the release"*): PR #39 opened with these records.
  `npm run release -- --apply --no-deploy` run from `main` at `3b7165e`, not the B&T branch: beta.10 sits on a `main`
  merge commit, and the branch adds records only. Verify green, image built, healthy on `:3011`, `verify:down` proved
  the live deployment unchanged. Tag `v1.0.0-beta.11` created, **not pushed**. Machine 2 unchanged.

## 2026-12-19 — U12: `1.0.0-beta.11` published and deployed to Machine 2

- **Owner**: pushed `v1.0.0-beta.11` (ruleset bypass, as designed) and merged PR #39. The tag's CI run passed all four
  jobs and published the image. Then *"create the release and send deploy to Machine 2"*: GitHub Release
  `1.0.0-beta.11` created (pre-release), from the drafted notes plus beta.10's upgrade and image lines.
- **First deploy** (15:16Z): *could not pull*; Machine 2 stayed on beta.10, healthy. I first suspected the image's new
  format (an OCI index with an attestation, where beta.10 was one Docker v2 manifest; `ci.yml` unchanged). The owner's
  run on Machine 2 **refuted** that: Docker 24.0.2 read the manifest and failed at the layer download with an IPv6
  *connection refused* from GitHub's range. Both `curl -4` and `curl -6` then answered, and a retry completed: a
  transient refusal.
- **Second deploy** (15:28Z; sent while the owner's retry was running, at the owner's request): `exit=0`, healthy,
  beta.11. Log: lock → before-change backup (migration 8→9, beta.10→beta.11) → schema 9 → running → catch-up 1
  inserted. The helper's wait was stopped mid-call; the answer was read from the task's result file rather than resent.
- **Open**: the live acceptance at the next real lockout.

## 2026-12-22 — U12: no lockout on Machine 2 at 7 s since beta.11; baseline recorded

- **Owner**: *"the new timeouts seem to be doing better with Spotify. Several extended pauses without having Spotify
  lock the api. Check the logs and record what we're seeing just in case things change in the future."*
- **Measured** (read-only: the deploy task's `logs` at 15:08Z; the scheduled backup of 2026-12-21T20:13Z, hash
  checked, read from a copy): no rate-limit line, no `spotify-wait` gap, one 17.7 s `errors` gap (a `fetch failed`).
  Idle stretches of 29.6 h, 2.8 h and at least 13.8 h, polling every 7 s throughout (about 514 requests an hour,
  counted from the code). Detail and the checklist for a recurrence: B&T summary §7.
- **Not shown**: that 7 s is the cause. There was one change (3 s → 7 s in the running container) and no control, and
  Spotify's quota is undocumented. Not the live acceptance either: no refusal arrived, so the gate's path is still
  unexercised. It stays open.

## 2026-12-22 — U12 manual Pause tested live on Machine 2 (pass); U11 and U12 closed (owner)

- **Owner**: *"Lets test the manual pause so we can mark that complete."* Owner pressed Pause (15:18:22Z) and Resume
  about 5 minutes later, with one track finishing in between, then took a backup. **Measured** (state file over the
  share, the deploy task's logs, the backup read-only from a copy, hash checked): the pause saved; one liked-set
  request denied at the gate; `observation_gap` 2 `paused`, 15:18:22.202Z → 15:23:37.541Z; the play in progress
  closed `observation-paused`; the catch-up recovered the track that finished during the pause. Pass. B&T summary §8.
- **Found**: the catch-up also inserted two rows from 2026-12-21 that Spotify's recently-played had stamped
  59 minutes late with one identical `played_at`: a duplicate of a live play (2418) and a track that sat at 0 s and
  never played (2417). The dedup matches only an end near `played_at`. That Spotify batched the write is inferred, not
  probed. Pre-existing, but U12 runs the catch-up more often.
- **Owner**: *"leave the rows, file issues for the rest, close both units"*. Rows 2417 and 2418 left in place. Filed
  **#41** (catch-up dedup), **#42** (ISRC recovery never stores the ISRC), **#43** (liked set after a start while
  closed), **#44** (ops: watch for the next lockout and run the refusal path's live check, with §7's checklist). The
  wrong sentence in IN-U12-4 step 3 (B&T §5, finding 1) corrected in place, the approved text kept.
- **U11 closed**: the cold walk of N4–N6, the exit test on Machine 2, sole recorder since 2026-10-28, Step 17 built and
  in use. Not walked cold: N1–N3, N7, N8. No measurement recorded for the Phase 5 items *WAL probed on the NAS volume*
  and *WebSocket handshake from off-machine*, so those boxes stay unticked.
- **U12 closed**: live on Machine 2, manual Pause → Resume passed live, no lockout at 7 s since the deploy. The refusal
  path (FR-84) has run only in the suite and on `:3011`; its live check is issue #44, an ongoing operations task.
- Remaining unit: **U13 Team Operations**, not designed. Issues #29 (Spotify's reason and wait) and #30 (pause polling)
  look delivered by `1.0.0-beta.11`; not yet checked against the code or closed.

## 2026-12-22 — U13 deferred to the backlog (owner)

- **Owner**: *"Put U13 into the backlog (not a high priority unless others start contributing)."* U13 Team Operations
  stays declared and unscheduled; it is taken up when a second contributor starts work. Marked in
  `unit-of-work.md`, `execution-plan.md` and `aidlc-state.md`. NFR-35…39 unchanged (still U13's).
- Consequence, noted: the W-items' move to GitHub Issues (NFR-35) is part of U13, so the backlog stays split between
  `requirements.md` §5.1 and the issues until then.

## 2026-12-22 — Issue #42 fixed on `fix-isrc-recovery` (a fix: BR-8.1 already specified it)

- **Owner**: *"lets address #41 and #42... the goal is to keep our play history as accurate as possible"*; for #42,
  *"Fix now, small schema mark"* (a question prompt; recommended option).
- **Measured first** (Machine 2's backup of 2026-12-22T15:25Z, read-only copy): **82 backfilled plays (72 tracks) had
  no ISRC and therefore no label verdict** (BR-8.3 scans plays *with* one); all from August 2026, since when the
  catch-up stores the ISRC itself. 52 of the 72 tracks already had an ISRC on another play; 0 of 1,528 tracks carry
  two different ISRCs. The work-set query always returned the same 25 newest plays, so the other 57 were never tried.
- **Probed live** (this PC, one token refresh, no new refresh token returned, nothing written): `GET /v1/tracks/{id}`
  for the 20 tracks with no ISRC anywhere returned `200` with `external_ids.isrc` for **all 20**. Positive control: a
  live play's track returned exactly its stored ISRC.
- **Fix**: migration 10 adds `play.isrc_lookup` (`no-isrc` | `not-found`, what Spotify answered; the work set's
  terminator, never set on a failure or refusal). The sweep copies an ISRC from another play of the same track (no
  request, only where exactly one is known), then asks Spotify once per remaining track and **stores** the answer. The
  startup log line reports the ISRC counts. Tests: 14 new; five deliberate breakages each caught (drop the store,
  drop the terminator, copy despite an ambiguity, mark on a failure, overwrite an ISRC). `npm run verify` green.
- **Replayed on a copy of Machine 2's history** (no Spotify client): migration 9 → 10 applied; **59 plays filled by
  the copy**; 23 plays (20 tracks) left for Spotify, which the probe says all answer; the label work set grows to
  62 plays, resolved over the following sweeps (25 per sweep through MusicBrainz).
- Takes effect only with a release and a deploy (the owner's). Not pushed.

## 2026-12-22 — U14 Play History Accuracy declared; Requirements Questions 41–43 written (issue #41)

- **Owner** (question prompt): #41 *"New unit via Inception"* (Units Question 10 = A); the rows recorded in error:
  *"with so few impacted records lets remove them to keep things simple (instead of having to deal with more records
  that "don't fit" the labelling model)"*. This overrides CONTRIBUTING's *play rows are never deleted*; FR-87 drafts
  the exception (an approved list, one migration, a before-change backup). The local fallback copy in `data/` stays
  untouched.
- **Measured** for the questions (Machine 2's backup of 2026-12-22T15:25Z, read-only copy): of 223 backfilled plays,
  2417 and 2418 (a late, batched stamp) and 259 (a duplicate 1.9 s from a live play) are wrong; 2299 and 90 very
  likely (one listen recorded twice); 72 unclear; 8 are plausible genuine repeats 1–5 h after a live play. A wider
  tolerance cannot separate them (1252, a repeat at 52 min; 2418, a duplicate at 59 min). What separates them is
  whether the app was watching, which `observation_gap` records for a running app since U12, and which nothing
  records for a stopped one.
- **Written**: Requirements Questions 41 (the rule), 42 (the old rows: by approved list), 43 (rejected entries: logged
  only); draft FR-86 and FR-87 (`requirements.md` §3.12); Units Question 10 with its answer; U14 in `unit-of-work.md`
  and `execution-plan.md`, numbered after the deferred U13 and built before it. Nothing ratified, nothing built.
- Branch `u14-inception`, stacked on `fix-isrc-recovery`, stacked on `u12-live-observation` (PR #45): all three append
  here. Not pushed.

## 2026-12-22 — Request economy reviewed; W-21 logged, no change (owner)

- **Owner**: *"Does the proposed plan minimize the number of redundant requests going out? Ideally we NEVER ask
  (Spotify, Musicbrainz, etc...) for information that is already in the database."* Checked against the code: the #42
  fix asks once per track and only for ISRCs not stored; U14's rule needs no request. Elsewhere, per-track enrichment
  re-asks for stored facts after each restart (739 of 2,155 live plays, 34%, were of a known track; an upper bound),
  and three caches re-read changing data (follows, 10 min; liked set, 6 h; MusicBrainz labels, 90/30 days).
- **Owner**: *"The comment about data changing over time makes sense... I don't think we need changes here (at least
  not now... maybe changes in the future). Leave U14 as accurate history and continue."* Logged as **W-21**
  (`requirements.md` §5.1); U14's scope unchanged.

## 2026-12-22 — U14 Requirements Questions 41–43 answered (A, A, A)

- **Owner** (question prompt, recommended options): Q41 = **A** (the catch-up inserts an entry only when the app was
  not watching; the 60 s duplicate and the continuation of a paused live play are rejected wherever they fall; the
  app records when it is not running). Q42 = **A** (an approved list, one migration, the before-change backup,
  Machine 2 only, `data/` untouched, CONTRIBUTING's written exception). Q43 = **A** (rejected entries counted and
  logged, kept nowhere). FR-86 and FR-87 already read this way; they await ratification.
- **Owner**: *"Push both, open PRs"* for `fix-isrc-recovery` and `u14-inception`.

## 2026-12-22 — FR-86 and FR-87 ratified; U14 Functional Design started (owner)

- **Owner**: *"ratify FR-86 and FR-87 and start Functional Design"*. FR-86 (the catch-up records only listens the app
  missed) and FR-87 (plays recorded in error removed by an approved list) ratified as drafted (`requirements.md`
  §3.12). U14 enters Functional Design: plan and questions first (`construction/plans/u14-functional-design-plan.md`).

## 2026-12-22 — ⚠️ Correction: plays 259 and 90 were misread (U14 evidence)

- **Found while measuring for U14's Functional Design plan.** The 2026-12-22 entries above (U14 declared; Requirements
  Questions 41–43) say play **259** duplicated live play 258 (the same track, 1.9 s apart) and play **90** was very
  likely one listen recorded twice, ending 2.3 min after live play 71 *of the same track*. **Both are wrong.** The
  query that listed neighbours marked the candidate's own row *SAME*, and I read the mark as belonging to the
  neighbour. Re-measured by track id, ISRC and title:
  - **259** is a *different* track; its implied span lies entirely inside live play 258 of another track (62 samples).
    Still wrong, as a contradiction of what the app watched, not as a duplicate.
  - **90** is a *different* track from 71; it fits the track played after 71 while the app was down. **Plausibly
    genuine**: kept, and taken off Question 42's removal list.
  - **72** stays unclear: its end falls 73 s after the app's first start, while it watched another track.
  - No historical row is a within-60-s duplicate. Wrong: 2417, 2418, 259, 2299 (4 of 223); unclear: 72.
- **Corrected in place**, the first text noted beside each: the evidence table and Questions 41–42
  (`requirement-verification-questions.md`), FR-86's acceptance (*keeps 90* added; 259's reason) and §3.12's summary.
  FR-86's rule and the owner's answers are unchanged; the correction is surfaced to the owner in the FD plan.

## 2026-12-22 — U14 Functional Design plan written (Q1–Q7)

- `construction/plans/u14-functional-design-plan.md` and the unit's `HANDOFF.md`. Measured for it (Machine 2's backup,
  read-only copy): the four removal candidates have no `decision_log` or `skip_attempt` rows; the 8 repeats arrive
  52 min to 14.8 h after the previous live play of their track closed; 2299 arrives 152 s after. Read: nothing records
  time the app was not running; the gap recorder starts before the startup catch-up.
- ⚠️ **Found**: a migration runs on every deployment of the public image, where play ids name other people's plays; the
  removal must match full identity (track id, start, end, provenance), never id alone. Written into Q6.
- Questions: offline listening (Q1), the continuation window (Q2), the deciding instant (Q3), the sign of life (Q4),
  entries from before tracking (Q5), the removal list (Q6), a user story (Q7). Recommended: A throughout, with Q1's A
  only if the owner does not listen offline.

## 2026-12-22 — U14 FD plan Q1–Q7 answered (all A); Functional Design written

- **Owner** (question prompts, recommended options): Q1 = A (*"No / rarely"* offline listening: reject when the app
  was observing, whatever it saw), Q2 = A (continuation window 30 min), Q3 = A (the entry's end decides), Q4 = A
  (a sign of life every 60 s), Q5 = A (before tracking began: not observing), Q6 = A (remove 2417, 2418, 259, 2299;
  keep 72 and 90: **FR-87's list approved**), Q7 = A (US-36).
- ⚠️ **Correction to Q4's option**: it said a crash leaves up to 60 s read as *observing*. The reverse: the
  `not-running` gap starts at the last sign of life, so up to 60 s **before** a crash is read as *not observing*, the
  safe direction. Corrected in the plan; the answer stands.
- **Written**: `construction/u14-play-history-accuracy/functional-design/` (business rules BR-112…117, domain
  entities, business logic model); US-36 in `stories.md`. No frontend document: no screen changes.
- ⚠️ **Surfaced, a privacy-posture choice** (BR-115.2): migration 11 matches the four rows by SHA-256 digests of their
  identity, so the public repository never holds the track ids and times of the owner's listening.
- **Measured** (history copy): the duplicate and continuation rules, applied to all 223 backfilled plays, match exactly
  one (2299). Awaiting the owner's approval of the FD.

## 2026-12-22 — Standing approval for simple units; U14 FD, NFR and Infrastructure Design approved under it

- **Owner**: *"These are fairly simple updates/fixes so please (using the guidance I've provided) assume approval for
  the design tasks and only pause when you need me for something or if there's a question that doesn't have a clear
  answer, or when you are ready test."* Applied to U14: the FD (BR-112…117) is **approved (assumed)**.
- **NFR Design** (plan Q1–Q3 assumed A): `construction/u14-play-history-accuracy/nfr-design/` — patterns P-112…117,
  logical components LC-110…116, property obligations PBT-111…116.
- **Infrastructure Design** (plan Q1–Q2 assumed A): one release `1.0.0-beta.12` for #42 and U14 behind one
  before-change backup; no compose, mount or setting change; a `:3011` rehearsal on a fresh backup of Machine 2.
  Checked for the rollback (IN-U14-3): `observation_gap.causes` has no CHECK and older code reads it as text without
  validation, so `not-running` rows are harmless to `1.0.0-beta.11`.
- Next: Code Generation. The owner is asked for nothing until the rehearsal is ready to test.

## 2026-12-22 — U14 Code Generation done (approval assumed); waiting for the owner's rehearsal

- `construction/plans/u14-code-generation-plan.md`, `construction/u14-play-history-accuracy/code/code-summary.md`.
  `npm run verify` 2,216 pass, 0 fail; 15 of 15 deliberate breakages caught.
- **Digests** computed read-only from the owner's 2026-12-22T15:25Z backup (`history.db` SHA-256 8af33101…): all
  2,378 identities distinct; none of the four referenced. **Replay** on a copy (deleted after): schema 9 → 11,
  *removed 4 of 4*, plays 2,378 → 2,374, the ids gone exactly 259, 2299, 2417, 2418.
- ⚠️ **Corrected in the FD**: BR-117.4 said the export does not include gaps; it does since U12 (BR-108.5), so
  `not-running` rows appear in it as one more cause. BR-115.3's log line now rides on the existing *migrated 11* line.
- **Checked for IN-U14-3** (rollback): `observation_gap.causes` has no CHECK, and `1.0.0-beta.11` reads it as text.
- Next, the owner's: a fresh backup of Machine 2 for the `:3011` rehearsal (IN-U14-4).

## 2026-12-22 — U14 Build & Test: rehearsal on `:3011` passed

- **Owner**: *"backup created, in downloads. push it and open the PR"*. Branch pushed; **PR #48** (base
  `u14-inception`).
- Rehearsal on the owner's 21:20:52Z backup (`construction/build-and-test/u14-build-and-test-summary.md`): before-change
  backup kept and verified; *removed 4 of 4*; 2,403 → 2,399 plays, decisions unchanged; an empty database reports
  *removed 0 of 4*; an orderly stop and a `docker kill` each wrote one `not-running` gap (the crash's starting 37.9 s
  before the kill); `verify:down` proved the live setup unchanged. Scratch copies deleted.
- Next, the owner's: merge #45 → #46 → #47 → #48, then the release `1.0.0-beta.12` and the deploy.

## 2026-12-22 — Release `1.0.0-beta.12` prepared (version bump on a branch)

- **Owner**: *"merged all four, run the release"* (#45, #46, #47, #48 merged). `npm run release` (plan) refused:
  *image-tag-exists 1.0.0-beta.11*, correctly; the version had not been bumped.
- Branch `release-1.0.0-beta.12`: `1.0.0-beta.12` in `package.json`, `package-lock.json`, the four compose files and
  the two install guides; the release-notes draft in U14's code summary; and U14's Build & Test commit, which missed
  #48's merge (pushed after it). After its merge: `npm run release -- --apply --no-deploy` from `main`.
