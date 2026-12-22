# Requirements Verification Questions

Please answer each question by filling in the letter choice after the `[Answer]:` tag.
If none of the options match, choose the last option (Other) and describe your preference
after the tag. Let me know when you're done.

**Context**: Greenfield project. Selected MCP server is `marcelmarais/spotify-mcp-server`
(see `aidlc-docs/inception/research/research-findings.md` for the evaluation).

---

## Question 1
What is the primary purpose of this project?

A) A working now-playing display I will actually use day to day

B) A learning exercise for MCP and local container deployment — the display is the excuse

C) A foundation for a larger Spotify tool (agent-driven playback control, library analysis)

D) All of the above, roughly equally

X) Other (please describe after [Answer]: tag below)

[Answer]: X - Initially the goal is to provide realtime details on the artists and tracks Spotify is selecting for me (things like artist name/genre/whether they're independant or signed/track info including publishing date, number of plays, etc). Depending on the information available through the API that might include more advanced agentic features like "how well does the track align with my preferences", and "is the artist in my followed group". Longer term if possible I would like to have an agentic tool that allows me to provide more guidance for selected music... It might take the form of a music player that replaces the spotify app (less desireable) OR an automation tool that is able to automate the spotify app directly. (for example, I can't tell the spotify dj that I don't want it to play music more than 5 years old so it frequently throws in "oldies" that I have no interest in... would like THIS app to just use the spotify controls to jump to the next track when an old track is played). 

Ultimately, would like a method to more precisely tune the artist and track list that spotify plays... with the goal of avoiding music I have a low liklihood of enjoying.

## Question 2
Beyond the currently-playing track, what should the app display?

A) Just the essentials — track, artist, album, album art, progress bar

B) Essentials plus playback context — active device, volume, shuffle/repeat state

C) Essentials plus the upcoming queue ("up next")

D) Everything the MCP server exposes — B and C combined

X) Other (please describe after [Answer]: tag below)

[Answer]: X- use answer A plus internet queried additional information as discussed in Question 1.

## Question 2a
**Album artwork is not available through the MCP server.** Its `getNowPlaying` tool returns
text only — no image URL. It does return the track ID, so art could be fetched by calling
the Spotify Web API directly, but that adds a second auth path alongside MCP. How should
we handle artwork?

A) Skip album art — text-only display, stay purely MCP

B) Fetch art from the Spotify Web API directly using the track ID, accepting the second auth path

C) Fork/patch the MCP server to include the image URL in its response, and use that

X) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
The chosen MCP server speaks **stdio only**. What deployment topology do you want?

A) Single container — the web app spawns the MCP server as a child process (simplest; this is what the provisional scaffold does)

B) Two containers with a stdio-to-HTTP bridge (e.g. `supergateway`) — more service-oriented, more moving parts

C) Kubernetes manifests rather than Docker Compose — I want to use the k8s side of Rancher Desktop

D) Two containers AND Kubernetes — the full exercise

X) Other (please describe after [Answer]: tag below)

[Answer]: A for now but don't create technical debt for a Kubernetes solution if possible (we may need to add a database layer in the future to track information)

## Question 4
Should the app be read-only, or also control playback?

A) Read-only — display what's playing, nothing else

B) Read-only now, but design so playback control can be added later without rework

C) Include basic playback control now (play/pause/skip)

X) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 5
How should the display stay current?

A) Browser polls the backend on an interval (simplest; ~1-5s)

B) Server-Sent Events — backend pushes updates to the browser

C) WebSocket — bidirectional, needed if playback control is added

X) Other (please describe after [Answer]: tag below)

[Answer]: C because we're likely going to want some amount of playback control in the future

## Question 6
How will you handle Spotify OAuth for a containerized app? (The MCP server's normal flow
runs `npm run auth` interactively and writes a token file.)

A) Authenticate once on the host, mount the resulting token file into the container as a volume

B) Run the OAuth flow inside the container, exposing the callback port and persisting tokens to a named volume

C) Supply a pre-obtained refresh token via environment variable / `.env` file

X) Other (please describe after [Answer]: tag below)

[Answer]: X - recommend a solution that is the most straightforward for the user.

## Question 7
Who and what can reach this app?

A) Localhost only, single user, no authentication — it's my machine

B) Reachable from other devices on my LAN (e.g. a wall-mounted tablet or spare monitor)

C) LAN-reachable with some basic access control

X) Other (please describe after [Answer]: tag below)

[Answer]: A - no access outside the local machine.

## Question 8
The selected MCP server (`marcelmarais/spotify-mcp-server`) declares **no license**. How
should we proceed?

A) Fine — personal local use only, pull it as a dependency and move on

B) Vendor the source into this repo so the build is reproducible, accepting the same caveat

C) Concerned — re-evaluate toward an MIT-licensed alternative even if less actively maintained

X) Other (please describe after [Answer]: tag below)

[Answer]: A but make a note that this is a concern if the tool is useful enough to be published as an open source project.

## Question 9: Security Extensions
Should security extension rules be enforced for this project?

A) Yes — enforce all SECURITY rules as blocking constraints (recommended for production-grade applications)

B) No — skip all SECURITY rules (suitable for PoCs, prototypes, and experimental projects)

X) Other (please describe after [Answer]: tag below)

[Answer]: X - because this is a local only tool keep security as simple as possible but there should be enough to insure that it is only ever accessed by the local system.

## Question 10: Property-Based Testing Extension
Should property-based testing (PBT) rules be enforced for this project?

A) Yes — enforce all PBT rules as blocking constraints (recommended for projects with business logic, data transformations, serialization, or stateful components)

B) Partial — enforce PBT rules only for pure functions and serialization round-trips (suitable for projects with limited algorithmic complexity)

C) No — skip all PBT rules (suitable for simple CRUD applications, UI-only projects, or thin integration layers with no significant business logic)

X) Other (please describe after [Answer]: tag below)

[Answer]: B - I think this will be a fairly simple application.


---
---

# Phase 5 round — Requirements Analysis re-entered (2026-10-07)

**Why this round exists**: Phase 5 (*Share*) was added on 2026-10-06 after Phases 0–4 delivered. Its
questions were first written into a separate `plans/phase-5-plan.md`, which **is not an AI-DLC artefact**.
Moved here on 2026-10-07 (user: *"use the existing process"*); that file is now a pointer. Q2 and Q5 of the
old plan were **unit design** questions and moved to the Units Generation round
([`../plans/unit-of-work-plan.md`](../plans/unit-of-work-plan.md), *carried to U9*).

Same convention as above: fill in the letter after `[Answer]:`; choose X and describe if nothing fits.

## Context for this round

**What changes, and what does not**

| | |
|---|---|
| **Single *user*** | **UNCHANGED.** One listener, one Spotify account, one corpus **per deployment**. Each person runs their own install on their own machine (user, 2026-10-06). Not multi-tenancy |
| **Single *developer*** | **CHANGES.** Others may review, test and contribute |
| **Single *machine*** | **CHANGES.** A deployment may move to a Synology (or other) Docker host on the same LAN |

**What this invalidates**: *"commit directly to `main`"* (`CLAUDE.md`) · *local-only access is the whole
security model* (`localGuard.ts`, Question 9 above) · *the install path is known* (it is tacit, never
walked cold).

**Facts measured 2026-10-06/07**

- `localGuard.ts:141` requires a **loopback `Host`**, so every off-machine request — page **and** WebSocket
  — returns 403. That is Question 9's answer working as specified, not a defect.
- `README.md` is **463 lines** describing a *"walking skeleton"* with *"enrichment not built yet"*. No
  `LICENSE`, `CONTRIBUTING` or `SECURITY` exists.
- NFR Q9 (U5) specified `smoke` and `knip` **in CI**; `ci.yml` runs **neither** (re-verified 2026-10-07).
- Spotify Premium is required for Development Mode (since 2026-03-09).

**Explicitly NOT in Phase 5**: internet exposure · multi-tenancy or a user model · a shared corpus or
cross-user analysis · W-6's wider programme (only its two shipped guards get wired into CI).

---

## Question 11 — ⭐ Security model once the app is not loopback-only
⚠️ **Blocks off-machine deployment (U9)**, and bounds U6's upload routes (BR-46: they stay local-only until
this is answered). Today the model is **no authentication**, with reachability as the entire control
(Question 9). The app has no identity concept, so "auth" here means gating the one user.

A) **Network layer only** — keep local-only enforcement; reach the app over a VPN (Tailscale/WireGuard). App unchanged ⭐ *recommended*

B) **Reverse proxy with authentication in front** (DSM's own, Caddy, Traefik); the app gains a trusted-proxy allowance in `localGuard` ⭐ *fallback*

C) **LAN allowlist** — accept configured hosts/CIDRs. ⚠️ Admits every device on the LAN, guests and IoT included

D) **Authentication inside the app** (shared secret/password). ⚠️ Largest new surface; must be implemented twice (HTTP and the WebSocket upgrade) — the exact split that caused the 2026-09-05 `403` incident

X) Other (please describe after [Answer]: tag below)

⚠️ Whatever is chosen, HTTP and the WebSocket upgrade must keep going through **one** policy function.

[Answer]:
I think long term we're going to want to implement robust industry standard security for web apps (to allow aws hosting or other cloud deployment). What short term pattern adds the minimal technical debt for that long term vision?

## Question 12 — Ratify U6's requirements, written during its Functional Design
⚠️ **Process correction.** When W-5 was promoted to unit U6, its requirements were written *during* the
design stage instead of here first. Their content comes from your FD answers; this question puts them
through the standard step. Text: [`requirements.md` §3.7](requirements.md) and story **US-28**.

| | |
|---|---|
| FR-57 | Create backup — one download, taken without stopping recording |
| FR-58 | Restore backup — upload, compare, confirm, replace; a failing file changes nothing |
| FR-59 | Undo last restore — exactly one previous history kept |
| FR-60 / FR-61 | Credentials / automation state never in a backup, never changed by restore |
| FR-62 | Nothing left behind beyond the one previous history |
| FR-63 | Settings pop-up (backup/restore, export, diagnostics); rules stay on the main screen |
| FR-64 | Every uploaded file passes one shared admission path |
| W-9 / W-10 | Deferred: scheduled off-site backups · TLS for in-app Spotify sign-in |

A) Ratify as written

B) Ratify with amendments (describe after [Answer]: tag below)

X) Other (please describe after [Answer]: tag below)

[Answer]:
A

## Question 13 — Check-in gating, given reviewers who may not contribute
Today: direct to `main`, no protection, CI advisory.

A) Protect `main`: PRs required, CI must pass, no force-push

B) A, **plus the owner may still push directly** (admin bypass) ⭐ *recommended*

C) Full review — every change needs a second approver. ⚠️ Blocks the person doing the work on people who signed up only to look

X) Other (please describe after [Answer]: tag below)

⚠️ Whichever: the required checks must include `smoke` and `knip`, or gating formalises the gap above.

[Answer]:
B

## Question 14 — `npm run smoke` in CI
⚠️ It is **weaker in CI**: a fresh checkout has no `history.db`, `secrets/` or corrupt snapshot, so it
proves each script **loads** rather than that it **behaves**. That is still what it asserts.

A) Run it in CI as-is, and **say in the workflow** it is a link check there and a behaviour check locally ⭐ *recommended*

B) Build fixtures so CI exercises more of each script (W-6 territory)

X) Other (please describe after [Answer]: tag below)

[Answer]:
A

## Question 15 — What does the README become?
It now serves three readers: a reviewer deciding whether to look, a user installing, a contributor changing.

A) **Short README** (what it is, status, where to read more) + `docs/INSTALL.md` + `CONTRIBUTING.md` ⭐ *recommended*

B) One long README, rewritten

X) Other (please describe after [Answer]: tag below)

[Answer]:
A

## Question 16 — Licence
⚠️ There is none, so contributors have no granted rights to use or modify the work. Needed **before**
anyone is invited. The repository being private does not remove the need. *(No recommendation — your
call. Plain-language differences only, not legal advice.)*

A) **MIT** — permissive, shortest; anyone may reuse, including in closed software

B) **Apache-2.0** — permissive like MIT, plus an explicit patent grant and contribution terms

C) **GPL-3.0** — copyleft; derivatives that are distributed must stay open under the same licence

D) **No open licence** — all rights reserved, with a written collaborator agreement instead

X) Other (please describe after [Answer]: tag below)

[Answer]:
C

## Question 17 — The install routine
User direction (2026-10-06): *"what we WILL need is an install routine (either manual or AI directions)
that every user will follow to configure their install for their use (on their own machine)."* It must
cover what is tacit today: Spotify Premium + a developer app registration and redirect URI · `npm run auth`
· `secrets/*.json` from their examples · `npm run rules:init` · MusicBrainz contact (NFR-14) · `docker
compose up -d` and the `localhost:3010` check · that automation starts **off** · and, for a returning
user, U6's *Restore backup*.

A) `docs/INSTALL.md` written for a person

B) Directions written for an AI coding agent to execute

C) **One source, both readers**: a step list where every step carries its **verification command and expected output** — what a person needs to check, and what an agent needs to execute ⭐ *recommended*

X) Other (please describe after [Answer]: tag below)

⚠️ Whichever: **walked cold, on a clean machine, by someone who does not already know it.**

[Answer]:
C

## Question 17a — Whose Spotify app registration does each user use?
My reading of your direction, to confirm rather than assume:

A) **Each user creates their own** Spotify developer app (own client id/secret) during install. No registration is ever shared, so Development Mode's per-registration user limit never applies ⭐ *my reading*

B) Users share **one** registration. ⚠️ Then the per-registration user limit matters and **must be probed** — this project has been wrong about Spotify's docs six times

X) Other (please describe after [Answer]: tag below)

[Answer]:
A and also we should insure credentials are never written to the repo.

---

## Phase 5 round — answer analysis and follow-ups (2026-10-07)

**Settled**: Q12 = **A** — FR-57…FR-64 and US-28 **ratified as written** · Q13 = **B** (protect `main`, owner
may push directly; required checks include `smoke` and `knip`) · Q14 = **A** · Q15 = **A** · Q17 = **C** ·
Q17a = **A** — each user creates their own Spotify app registration, so the per-registration user limit never
applies and needs no probe.

**Still open**: **Q11** (answered with a question — see Q11a) · **Q16** (licence — blank) · and Q17a's added
clause, which is a new requirement (Q17b).

---

## Question 11a — What short-term security pattern adds the least debt toward industry-standard cloud security?

You asked this in answer to Question 11, about a long-term goal of running on AWS or another cloud.

**The industry-standard shape for a web app like this one** is *delegated authentication*: the app never sees
a password. An identity provider (OIDC — Cognito, Google, Entra ID, Auth0…) signs the user in, and something in
front of the app — a load balancer or proxy — enforces it and terminates TLS. The app receives a **signed
identity token** with each request and verifies it. On AWS, the Application Load Balancer does this natively
(its OIDC/Cognito authentication action forwards a signed JWT); Cloudflare Access, `oauth2-proxy`, Authelia and
Authentik do the same in front of any server, including a NAS. *(Product behaviour as documented — the exact
header and key-endpoint details get verified in U9's design, per this project's probe rule.)*

**So the least-debt short-term step is to build the app's half of that shape now** — the part that does not
change when the front end changes:

- `decideAccess` gains a **trusted-proxy mode** that requires a **verified identity token** on every request —
  HTTP **and** the WebSocket upgrade, still through the **one** policy function.
- What sits in front is configuration. On the NAS today: a proxy with OIDC sign-in. In AWS later: the ALB. The
  app does not change between them.
- TLS ends at that proxy, which also **unblocks W-10** (Spotify sign-in from inside the app needs HTTPS).

A) **VPN only for now** (Question 11 A). Zero app change and zero debt — but zero progress: the cloud move
starts from nothing

B) **Delegated authentication, with a signed-token check in the app** ⭐ *recommended.* Short-term front: an
OIDC-capable proxy on the NAS (choice of product is U9's). Long-term: swap in the cloud load balancer; the app
side stays

C) B's shape, but the app trusts a **plain identity header** instead of verifying a signed token. Simpler now —
⚠️ but anything that reaches the app without passing the proxy can forge it, and that is exactly the gap a
cloud move widens. Debt you would pay back first

D) **Login inside the app** (Question 11 D). ⚠️ This is the debt: sessions, password storage and a second
WebSocket path, all replaced when you move to an identity provider

X) Other (please describe after [Answer]: tag below)

⚠️ Hosting your own deployment in the cloud is still **single-user** — one person's install. This does not
reopen multi-tenancy.

[Answer]:
B - and fyi the synology nas has an OAuth service (installed but not configured to support any apps currently) if that is of any use. As we work through this it may be beneficial to find an mcp server for synology products to allow you to automate configuration tasks as needed (faster than walking me through them). The Nas hostname is Machine 2 (192.168.0.223).

## Question 17b — Enforce "credentials are never written to the repo"

Your Q17a answer adds this. **Measured 2026-10-07**: `.gitignore` ignores all of `secrets/` except the three
`*.example.json` templates, and a scan of **every commit in the history** found **no credential values** — the
only matches were the templates' placeholders (`your-spotify-client-secret`, `mb_paste…`). ⚠️ But **nothing
enforces it**: one `git add -f`, or a new credential file outside `secrets/`, and it is committed. NFR-05 covers
logs, UI and the database — not the repository.

A) Record it as a requirement; `.gitignore` stays the only control

B) **New NFR-28, enforced in CI**: a secret scanner on every push (e.g. `gitleaks`) **plus** a test that the
only tracked files under `secrets/` are `*.example.json` ⭐ *recommended*

C) B, plus a local pre-commit hook so a credential is stopped before it is committed, not after it is pushed

X) Other (please describe after [Answer]: tag below)

⚠️ With Q13 = B, the owner can push directly to `main`, so the CI check runs **after** the push. C is the only
option that stops a credential before it leaves the machine.

[Answer]:
B

---

## Phase 5 round — final answer analysis (2026-10-07) — ✅ ROUND COMPLETE

| Q | Answer | Becomes |
|---|---|---|
| 11 / **11a** | **B** — delegated authentication; the app verifies a **signed identity token** | **NFR-29** |
| 12 | A — FR-57…FR-64 and US-28 ratified | requirements §3.7 |
| 13 | B — protect `main`, owner may push directly | **NFR-30** |
| 14 | A — `smoke` in CI as a link check, said so in the workflow | **NFR-31** |
| 15 | A — short README + INSTALL + CONTRIBUTING | **NFR-33** |
| 16 | **C — GPL-3.0** | **NFR-32** |
| 17 | C — one install routine for a person and an agent, every step verifiable | **FR-65** |
| 17a | A — each user registers their own Spotify app | **FR-65** |
| **17b** | **B** — credentials never committed, enforced in CI | **NFR-28** |

No contradictions. Consistency checks:
- **Q13 = B + Q17b = B**: with an owner bypass, the CI secret scan runs **after** a direct push, so a credential
  could reach GitHub before CI flags it. Accepted knowingly (C, a local pre-commit hook, was offered).
- **Q11a = B + W-10**: TLS terminating at the proxy is what unblocks in-app Spotify sign-in later.
- **Q16 = C + the bundled MCP server** — see the finding below.

**Recorded from the Q11a answer, for U9's design** (not decided here): the user's Synology NAS has its OAuth
service installed but not configured — a candidate identity provider, to be **probed** rather than assumed;
and a Synology MCP server could let the agent perform NAS configuration directly. ⚠️ That would hand an agent
**administrator credentials to the NAS** — a credential under NFR-28 and a least-privilege question in itself.

### ⚠️ Finding raised by Q16 — the bundled MCP server has NO licence

Checked 2026-10-07: `marcelmarais/spotify-mcp-server`, which the `Dockerfile` clones and builds into the image,
has **no LICENSE file** and GitHub reports **`license: null`**. Without a licence the default is *all rights
reserved*. The app's own 95 runtime dependencies are MIT / ISC / BSD — all GPL-3.0-compatible.

What this does and does not affect (plain language, not legal advice):
- **This repository** does not contain the server's code — it is fetched at build time — so licensing *this*
  code GPL-3.0 is unaffected.
- **Each user building their own image** fetches it themselves, as today.
- ⚠️ **Publishing a built image** (a registry, a NAS package) would **redistribute** unlicensed code. **Do not
  publish an image until this is resolved** (NFR-32). Options for U8: ask the author to add a licence ·
  replace the server · keep build-it-yourself as the only install path.


---

# Addendum to the Phase 5 round — app versioning (2026-10-08)

Raised by the user before U7 began: the **schema** is versioned (v7, forward-only migrations), but is the
**app**? Owner settled by the user: **U8**, because that is when installs by someone else begin and a version
starts to matter. Only the scheme is open.

## Question 18 — The application version scheme

**Measured 2026-10-08**: the app has been `0.1.0` since the first commit — 114 commits and seven delivered units
(U0–U6) later. It is written in four places, none of them managed:

| Where | Problem |
|---|---|
| `package.json` `version` | never bumped |
| image tag `spotify-now-playing:0.1.0` (`compose.yaml`, `compose.verify.yaml`) | every build **overwrites** it, so rollback has relied on hand-made tags (`u4-rollback`, `u5-rollback`) |
| U6 backup manifest `appVersion` (BR-44.4), read from `package.json` | always `0.1.0` — **looks like provenance, records none** |
| MusicBrainz User-Agent, from `appVersion` in the gitignored `secrets/musicbrainz.json` | a **second copy, per install**, that no bump can reach — the User-Agent would misreport the version (NFR-14) |

No git tags exist. ⚠️ **The schema version stays separate** whatever is chosen: it answers *can this database be
opened*, the app version answers *which code is this*.

A) **Semantic Versioning, pre-1.0 = development.** `0.MINOR.PATCH` — MINOR per delivered unit, PATCH per fix
release (today would be `0.7.0`). `1.0.0-beta.N` pre-releases once someone else installs it (U8/U9), **`1.0.0`
when FR-65's install routine has been walked cold**. After 1.0, MAJOR means *an existing user must act by hand*
— an existing `rules.json` no longer loads, an older backup cannot be restored, or credential setup changes; the
UI's own HTTP API is not a public interface. **One source of truth** (`package.json`): the image tag, the backup
manifest and the User-Agent all derive from it, `appVersion` is removed from `musicbrainz.json`, each release
gets a git tag `vX.Y.Z`, rollback uses the previous version's image instead of `uN-rollback`, and the version is
shown in the UI / `/api/diagnostics` ⭐ *recommended*

B) As A, but with `0.x` itself carrying the stage (e.g. `0.1–0.4` alpha, `0.5–0.9` beta) instead of SemVer
pre-release labels. ⚠️ Tools that compare versions do not know that convention; `-beta.N` they do

C) Calendar versioning (`2026.10.0`). Says *when*, not *what changed*. ⚠️ Cannot express "this release breaks
your rules file", which is the one thing a user installing it needs to know

X) Other (please describe after [Answer]: **A** (user, 2026-10-12) — ratified as **NFR-34** in `requirements.md`. Owner: U8. tag below)

⚠️ **Until U8, every backup's manifest records `0.1.0`** — U7's included. Accepted when the owner was chosen.

[Answer]:

---

# U7 round — Requirements Analysis for Configuration Management (2026-10-08)

Per U7 FD plan **Q9 = A**: U7's requirements are ratified **here, before** its Functional Design is written — the
order U6 had to correct afterwards (Question 12). Their content comes from your answers in
[`u7-functional-design-plan.md`](../../construction/plans/u7-functional-design-plan.md) §3 and §3a. **Nothing
below is in `requirements.md` yet**; it is written there only once ratified.

## Question 19 — Ratify U7's requirements

| ID | Proposed requirement | From |
|---|---|---|
| FR-66 | **Download and upload the rules.** Download gives the current `rules.json`. An upload passes FR-64's admission path and U3's validator **before anything is written**; the user then sees a **comparison** — rules added, removed and changed, by id, and any that would become *disabled with a reason* — and confirms. Applied **without a restart**. A refused upload changes nothing, and the refusal names the rule and field | Q1, Q2a, Q3 |
| FR-67 | **A rules write can never silently lose rules.** An upload that removes **every** rule, or **more than half**, needs a typed confirmation. An upload based on an **older version** than the file now on disk (changed by hand or in another tab since it was downloaded) is **refused**. A rules write **never** changes the automation switch or halt latch | Q2b, c, e |
| FR-68 | **Undo last rules change**: exactly one previous rules file is kept and can be put back | Q1, Q2d |
| FR-69 | **Spotify credentials in Settings**: fields for client id, client secret, redirect URI and refresh token, plus *Upload spotify-config.json* that fills the same form. Saving **requires every field** and **replaces the whole set** — nothing is carried over and **no previous copy is kept**, which the UI states before saving. The secret and refresh token are **never shown back** (only *set · replaced &lt;when&gt;*); the client id is shown partly, the redirect URI in full. **Guidance text** in the section explains how to obtain each value (registering a Spotify app, running `npm run auth`) | Q4, Q4a, Q5 |
| FR-70 | **MusicBrainz contact in Settings**: one field, shown masked (`<email address>`), refused if empty or a placeholder — the same rule the app applies at startup (NFR-14) | Q4b |
| FR-71 | **A Spotify failure is never reported as "nothing playing".** When the Spotify connection returns an error, the poll is a **failure**: the Spotify indicator shows it with the reason, and it is not counted as an idle poll (M4). A genuine *nothing playing* still reads as healthy | Q6 |
| FR-72 | **Restore can also restore rules — only if asked.** When a backup holds rules, the restore dialog says whether they are identical to or differ from the current ones and offers an **opt-in, unchecked** *"also replace my rules"*, with FR-66's comparison and FR-67's guards. The rules are applied **only if the database restore succeeds**; otherwise, and when not ticked, the current rules are untouched. **Amends BR-48.7 / FR-58** | Q7, Q7a |
| US-29 | Persona **P2 (Curator)**: *"Change my rules and my credentials from inside the app, on any machine it runs on, without ever silently losing rules or breaking recording."* | Q8 |

Unchanged and still binding: **FR-60** (restore never changes credentials) · **FR-61** (nor the automation state) ·
**NFR-01…04** (every new route is local-only until NFR-29/U9).

⚠️ **FR-71 is a precondition of FR-69**, not a companion: with FR-69's *"write it and let the user find out"*
(Q5 = B), finding out depends on a bad credential showing as a failure. It ships no later than FR-69.

A) Ratify as written ⭐

B) Ratify with amendments (describe after [Answer]: tag below)

X) Other (please describe after [Answer]: tag below)

[Answer]:
A
---

## Question 19a — Where do the rules download/upload controls go?

⚠️ **FR-63** (ratified, Question 12) says *"rules and the automation switch stay on the main screen"* — the Rules
pop-up opened from it — while backup, export and diagnostics live in Settings.

A) **In the existing Rules pop-up**, beside the rules they act on; credentials go in Settings. FR-63 unchanged ⭐

B) In Settings with the other file transfers (backup, export). ⚠️ Amends FR-63

X) Other (please describe after [Answer]: tag below)

[Answer]:
A - the backup restore process can affect rules as part of it... but all other rules processes should be in the rules pop-up to keep it straightforward for users.
---

---

# U8 round — Requirements Analysis for Team Workflow & Onboarding (2026-10-12)

Per U8 FD plan **Q9 = A**: U8's stories are ratified **here, before** its Functional Design is approved — the order
U7 followed (Question 19). U8's requirements themselves (FR-65, NFR-28, NFR-30–NFR-34) are already ratified.

## Question 20 — Ratify U8's stories and a fourth persona

| ID | Proposed | From |
|---|---|---|
| **P4** | **The Contributor** — a developer who did not write this project and has none of its tacit knowledge: they read the repository, run the checks, and change code through a pull request. ⚠️ The first persona who is **not the app's user**; P1–P3 all describe the one person whose listening is recorded | Q9 |
| **US-30** | Persona **P1 (Listener)** — *"Install the app on my own machine with my own Spotify account, following one document, and know at every step that it worked."* Acceptance: every step in `docs/INSTALL.md` has a command and the output to expect · I register my **own** Spotify app; nothing is shared with another install · it works on Windows + Rancher Desktop and on Docker Engine on Linux · I can move my history in with *Restore backup* · when finished, the app is recording and its indicators are green · no step needs knowledge outside the document. *Covers FR-65, NFR-33* | Q9, Q2, Q3 |
| **US-31** | Persona **P4 (Contributor)** — *"Clone the project, run its checks, and propose a change that CI judges before it reaches `main`."* Acceptance: `CONTRIBUTING.md` says how to set up, run `npm run verify`, and which path a change takes (a fix by PR; a feature through AI-DLC) · CI runs typecheck, tests, `smoke` (stated as a load check), `knip` and the secret scan on my PR, and `main` cannot take a change that fails them · a credential I commit by mistake fails CI · the licence (GPL-3.0) tells me what I may do. *Covers NFR-28, NFR-30–NFR-33* | Q9, Q4, Q7 |

Also logged (not a requirement): backlog **W-14** — going public, then GitHub vulnerability reporting (Q10).

A) Ratify as written ⭐

B) Ratify with amendments (describe after [Answer]: tag below)

X) Other (please describe after [Answer]: tag below)

[Answer]: 
**A** (user, 2026-10-12) — ratified as written. P4 added to `personas.md`; US-30, US-31 to `stories.md`.

---

# Team-operations round — Requirements Analysis for working as several developers (2026-10-12)

**Why this round exists.** Reviewing U8's Functional Design, the user asked where **GitHub issues** and the other
multi-developer activities were. They were nowhere: Phase 5's questions (13–17b) cover gating, the README, the
licence and the install, and **none covers how several developers coordinate**. The user chose (2026-10-12) to keep
**U8 as groundwork** — install, CI gates, versions, licence — and put team operations in a **new unit** (Units
Question 6). Per the standard process, new scope re-enters Inception here before anything is designed.

**Measured 2026-10-12**: 145 commits, **one author**. The backlog (W-1…W-14) and open items live in
`requirements.md` and `CLAUDE.md`. `.github/` holds `copilot-instructions.md` (a Mermaid skill pointer only) beside
`CLAUDE.md` — two agent-instruction sources already.

## Question 21 — Issue tracking

A) **GitHub Issues becomes the backlog.** Each open W-item and open item migrates to one issue; `requirements.md`
§5.1 keeps a **pointer table** (W-id → issue) so old references still resolve, and new ideas start as issues. A
**feature** issue still re-enters AI-DLC before design; the AI-DLC records cite the issue number ⭐ *recommended*

B) Issues for **bugs and contributor requests only**; the backlog stays in `requirements.md`. ⚠️ Two places to look

C) As A, plus a **GitHub Projects board** for status (to do / in progress / done)

X) Other (please describe after [Answer]: tag below)

[Answer]:
A
---

## Question 22 — ⚠️ The AI-DLC records are single-writer

`audit.md` is **one append-only file**, every entry added at its end; `aidlc-state.md` has **one** *Current Stage*.
Two developers on two units would **conflict on every PR**, and *the current stage* stops meaning anything when two
are open at once.

A) **Keep the standard AI-DLC files, make them merge cleanly.** `audit.md` gets **`merge=union`** in
`.gitattributes` — correct *because* it is append-only: both sides' new entries are kept, each timestamped (⚠️ to be
**probed**, not assumed). `aidlc-state.md` is restructured to **one section per unit**, so concurrent work edits
different lines. `CLAUDE.md` holds no current state (U8 BR-67.3 already removes it) ⭐ *recommended*

B) One audit **file per entry** (`audit/<timestamp>.md`) — conflict-free by construction. ⚠️ Departs from the
standard AI-DLC layout, which the project has chosen to keep

C) Keep them as they are; conflicts resolved by hand

X) Other (please describe after [Answer]: tag below)

[Answer]:
A
---

## Question 23 — Who approves a pull request, and who approves an AI-DLC gate?

A) **The owner approves every AI-DLC gate.** `CODEOWNERS` makes the owner a **required reviewer** on `aidlc-docs/`
and the **security-sensitive paths** (the local-access guard, the upload admission path, configuration and
credential writers, playback control); any other path needs **one approving review** from a maintainer. The owner's
direct push stays (Q13 = B) ⭐ *recommended*

B) The owner reviews everything

C) No required review — CI only

X) Other (please describe after [Answer]: tag below)

[Answer]:
A
---

## Question 24 — Releases with more than one contributor

A) A **`CHANGELOG.md`** (Keep a Changelog format): each PR adds its line under *Unreleased*; the **owner cuts a
release** — moves *Unreleased* under the new version, bumps `package.json`, tags (NFR-34) ⭐ *recommended*

B) **GitHub release notes generated from PR titles and labels**; no changelog file

C) Both

X) Other (please describe after [Answer]: tag below)

[Answer]:
A
---

## Question 25 — The smaller pieces (choose all that apply)

A) **PR and issue templates** — the PR template asks *which path* (fix / feature), *which requirement or BR*, and
*`npm run verify` output*

B) **Dependabot** for npm and GitHub Actions — weekly, grouped, so it does not flood one maintainer. ⚠️ An
update to the pinned MCP server ref is **never** automatic (it changes the recording instrument)

C) **One agent-instruction source**: `CLAUDE.md` is the source; `.github/copilot-instructions.md` and an `AGENTS.md`
point to it, so a contributor's Copilot or other agent reads the same traps

D) **A discussion space** (GitHub Discussions) for questions that are not work items

[Answer]:
I am not a GitHub dev so do not know what the best practices are when laying out a small team project, please recommend all that make sense given the intended scope of the work.

C and D both seem prudent to me... A and B I'm not sure.

*Follow-up (2026-10-12, question prompt)*: Claude recommended A and B too (templates: a checklist so reviews do not depend on the owner asking; Dependabot: weekly grouped update PRs that CI judges, MCP pin excluded). User: **"A, B, C, D (Recommended)"**.

**Round result**: Q21 A · Q22 A · Q23 A · Q24 A · Q25 A+B+C+D → **NFR-35…NFR-39** in `requirements.md`, owner **U10** (Units Question 6 = A).
---

---

# Round: the connector upgrade before U9 (opened 2026-10-18)

Owner, approving U8: *"before we move to u9 let's insert a step to update to the mcp version that lets us build a
container for easier deployment."* Background is in backlog **W-15** (`requirements.md`). Checked 2026-10-18: upstream
`spotify-mcp-server` is **MIT** since commit `6065ce5c` (2026-10-16), which is still its newest commit, **17 commits**
ahead of our pin `7b5fde63`. It publishes **no tags**, so we keep pinning by commit.

## Question 26 — What the upgrade must prove before it ships

The 17 commits include three changes that touch how this app works (W-15). Each is **probed on the `:3011`
verification install first**, never on the live one:

1. **`b56bb07` "write the config atomically"**: write-temp-then-rename onto our **single-file** bind mount of
   `spotify-config.json` either fails or silently detaches the container's view, and token refresh breaks.
2. **`d7445af` "Migrate to MCP v2"**: protocol and dependency changes against our MCP client.
3. **Output-format changes** (`read.ts`, explicit flag, album name): the live path parses the server's **text**
   (R6), and PBT-66 scans its error texts.

A) **All three are acceptance criteria.** The upgrade ships only when the verification install shows: a token
refresh **lands** and is seen by the container across a refresh cycle; now-playing parses the new output (property
tests updated to the new shape); PBT-66 passes against the new source; and a play is recorded end to end. If (1)
fails as predicted, `spotify-config.json` moves to a **directory mount** (the `config/` and `state/` pattern), and
`CredentialsWriter` follows ⭐ *recommended*

B) As A, but also adopt upstream's new features (HTTP transport, OAuth mode, `getFollowedArtists`). ⚠️ Scope creep:
none of them is needed for the container, and each widens what the app exposes

X) Other (please describe after [Answer]: tag below)

[Answer]: **X** (owner, 2026-10-18, question prompt): *"The only real change the mcp update needs is to move to the new version with the GPL allowing redistribution (insuring that any changes to the library are accounted for on our end)."*

*Recorded reading*: scope is **the pin move only**; none of upstream's new features (B is rejected). "Accounted for on our end" is A's acceptance criteria: each upstream change that reaches this app (atomic config write, MCP v2, output format) is probed on `:3011` and adapted to, including the directory-mount fallback if the atomic write breaks the single-file mount. ⚠️ Licence note: upstream's new licence is **MIT** (`6065ce5c`), not GPL. MIT is what permits redistribution; GPL-3.0 is this app's own licence (NFR-32), and MIT's notice must ship in the image.

---

## Question 27 — What "a container for easier deployment" means here

Once the pin is on the licensed commit, NFR-32's blocker is gone and a built image **may** be distributed. That leaves
how it gets to another machine (U9's NAS) and to README's *App only (coming soon)*:

A) **CI builds and publishes the image on every release tag** to **GitHub Container Registry**
(`ghcr.io/kuhndj67/spotify-companion:<version>`). It stays **private while the repository is private**, so pulling
needs a read token; this is the same least-authority model as the walk. The image carries the licence notices:
GPL-3.0 for this app and **MIT for the bundled connector** (MIT requires its copyright notice to travel with copies).
README *App only* gets real steps (pull, the two secrets, `docker compose up`), walked like INSTALL.md ⭐ *recommended*

B) **No registry**: each release attaches a `docker save` tarball that the user loads by hand. No registry
credential, but a large file per release, and every update is a manual copy

C) **Make publishing possible, but don't publish yet**: the pin moves and the notices go in; the publishing route is
decided in U9, which is the first consumer

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, question prompt: *"A: GHCR on release tag (Recommended)"*).

---

## Question 28 — How the connector is updated from now on

A) **Keep pinning one upstream commit** (R7), and move it only as deliberate work with Q26's three probes. Dependabot
stays **excluded** for it (NFR-39); CI's PBT-66 is the early warning ⭐ *recommended*

B) **Fork** `spotify-mcp-server` under this account and pin the fork. That gives control over its changes, but it is
a second codebase to maintain

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, question prompt: *"A: keep pinning (Recommended)"*).

---

# Round 2026-10-18 (b): data safety for users and developers (new unit before the NAS)

Raised by the owner while reviewing public readiness: *"we don't want new users accidentally getting my listening db
in THEIR deployment … we also want people to be able to deploy updated versions without losing their own db (maybe
part of the pipeline?) AND we want developers to be able to (as easily as possible) develop code without worrying
about accidentally losing their own database during an update."* Placement and the sample database were answered at
once (question prompt): **a new unit before the NAS**; **no sample database**.

**Measured 2026-10-18 (not reasoned)**:
- ✅ A new user cannot get the owner's database: no `.db` is tracked; `data/` is ignored by git and by the image build;
  `scripts/check-image.sh` refuses `history.db` or `data/` content in a published image; *App only* `setup` creates an
  empty `data/`.
- ❌ **No automatic backup** before a schema migration or a release; every `backup-before-…` folder in `data/` was made
  by hand.
- ❌ **Automatic snapshots have not run since 2026-10-03**: the 24-hour timer starts at process start and never runs
  at startup, so a container restarted at least daily (every release) never snapshots. Diagnostics shows **`ok`
  "scheduled; none written yet"**: a false green.
- ❌ **No single-writer guard**: host `npm start` defaults to the SAME `data/history.db` as the container
  (`src/config.ts:112`); `busy_timeout` makes two writers take turns, it does not stop them. Only the rule in
  `CLAUDE.md` prevents it. `git clean -xdf` deletes `data/` (gitignored).
- ❌ ***App only* has no update path**: its `compose.yaml` names one version and `setup` refuses to overwrite it.

## Question 29 — Automatic backup before a risky change

A) **Both**: (1) at startup, before applying any schema migration, the app takes an in-app backup (U6's mechanism,
the one writer) and refuses to migrate if the backup fails; (2) `npm run release -- --apply` asks the RUNNING app for
a backup before it builds and deploys, and refuses to deploy if it cannot get one. A bounded number kept, outside the
snapshot rotation ⭐ *recommended*

B) Before a migration only (the app's own duty; the release relies on it)

C) Before a release only (the pipeline's duty; a manual `docker compose up` after a pull is unprotected)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, question prompt: *"A: both (Recommended)"*; the line in this file was left blank).

---

## Question 30 — Stopping a second writer

A) **A lock file beside the database**, held by the running process with a heartbeat: a second process (container or
`npm start`, through the same bind mount) that finds a fresh lock **refuses to open the database** and says which
process holds it; a stale lock (no heartbeat for a set time, e.g. after a crash) is taken over and logged. ⚠️ Probed
across the Rancher bind mount before it is relied on ⭐ *recommended*

B) SQLite's own exclusive locking mode. ⚠️ Its behaviour across the Windows↔container bind mount is unknown and must be
probed; WAL mode and backups interact with it

C) Documentation only, as today

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, in this file).
---

## Question 31 — Where a developer's data lives

A) **Host runs default to a separate folder**, `data-dev/` (gitignored): `npm start` can then never touch the
container's `data/history.db` unless the developer points `HISTORY_DB_PATH` at it on purpose. With Q30's lock that is
two independent guards. The container keeps `data/` ⭐ *recommended*

B) A host run **refuses to start** without an explicit `HISTORY_DB_PATH`

C) Move **every** install's data outside the repository folder (e.g. under the user profile), which also survives
`git clean -xdf`. ⚠️ Changes INSTALL, backups and every existing install's paths

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, in this file).
---

## Question 32 — Updating an *App only* install

A) **An `update` command in the image**: `docker run --rm -v "${PWD}:/work" ghcr.io/…:<new version> update` asks the
running app for a backup (Q29), then rewrites **only the image line** of the folder's `compose.yaml` to its own
version (the user's other edits kept), and prints `docker compose up -d` as the next step. It refuses to move to an
older version ⭐ *recommended*

B) Documentation only: "edit the version in `compose.yaml`, take a backup first, then `docker compose up -d`"

C) A floating `latest` tag. ⚠️ Contradicts BR-72.4 (no floating tag) and gives no control over when an update happens

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, in this file).
---

## Question 33 — Fixing automatic snapshots (the false green)

A) **Schedule from the newest snapshot on disk, not from process start**: at startup, if the newest snapshot is older
than the interval, take one (at most one per interval, so a restart loop still cannot rotate history out). And
diagnostics shows **`warn`** when the newest snapshot is older than two intervals, **`fail`** when none exists after
one interval of uptime, never `ok` for "none written" ⭐ *recommended*

B) Fix the diagnostics only, so the gap is visible

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-18, in this file).

---

# U10 amendment (2026-10-21) — telling a user a new version exists

Raised by the owner on going public: *"how do users know a new version is available, and do we need an 'update'
feature added that automates stepping up to new versions? (does this need to be a unit?)"* **Updating** is already
**FR-79** (Question 32 = A). **Knowing** is covered nowhere. Decided at once (owner, *"Yes to both"*): every release
gets a **GitHub Release** with notes, and the documents point at the Releases page (`audit.md`, 2026-10-21 20:30Z).
These questions are about an **in-app** notice, added to U10's round so they are ratified with it, before U10's
Functional Design. No new unit.

**Measured 2026-10-21 (not reasoned)**, as an anonymous client:
- ⚠️ `GET https://api.github.com/repos/kuhndj67/spotify-companion/releases/latest` → **404** while every release is a
  pre-release. A check built on it would always say *up to date*: the *wrong request shape looks like absent data*
  trap.
- `GET …/releases?per_page=5` → `v1.0.0-beta.8`, `"prerelease": true`. The list includes pre-releases.
- Anonymous limit: `X-RateLimit-Limit: 60` per hour, per IP address.

⚠️ **Why this is the owner's decision**: it would be the app's first outbound call to a service that is neither Spotify
nor MusicBrainz. GitHub learns the user's IP address and, from the timing, that they run the app. NFR-07's local-only
posture does not forbid outbound calls (Spotify and MusicBrainz are outbound), but each one is a disclosure.

## Question 34 — Should the app say when a newer version exists?

A) **Yes, quietly**: one line in **Settings**, beside the version (*"1.0.0-beta.9 is available: what changed"*,
linking to its Release page), and a small indicator in the status bar only when one exists. It never updates
anything itself: updating stays FR-79's `update` command, which the line names ⭐ *recommended*

B) **Settings only**, with no status-bar indicator

C) **No**: the Releases page and *Watch → Releases* are enough (already documented)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-21, question prompt).

## Question 35 — Consent for the check

A) **Off until the user turns it on** (opt-in) in Settings, with one sentence saying what is sent and to whom. A fresh
install makes no call to GitHub ⭐ *recommended*, because it keeps the default install's outbound traffic to the two
services it cannot work without

B) **On by default**, with a Settings switch to turn it off (opt-out). More users would see updates; every install
calls GitHub unless changed

C) **Never in the background**: a *Check for updates* button in Settings, one call per click

X) Other (please describe after [Answer]: tag below)

[Answer]: **B** (owner, 2026-10-21, question prompt), against the recommendation: **on by default**, with a Settings
switch to turn it off. ⚠️ A fresh install therefore calls GitHub; the Settings sentence saying what is sent and to whom
still applies (it is now the user's only notice of the call).

## Question 36 — How the check is made

A) **At most once a day, and once shortly after start**: one anonymous `GET …/releases?per_page=10` (the list, because
`/latest` hides pre-releases; see above), no account and no identifiers beyond what any HTTP request carries
(the User-Agent names the app and its version, as the MusicBrainz client's does). Pre-releases count while the
running version is itself a pre-release; a stable install is told only of stable releases. A failed check is
**silent**: Settings shows *"could not check (time)"*, and the status bar never shows an error for it. **Never
touches the poll's Spotify budget** ⭐ *recommended*

B) **Only at startup** (every restart, including each release, checks once)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-10-21, question prompt). Ratified as **FR-81**.

---

# Round 2026-10-29: the app's Spotify request budget (issues #29 and #30)

Raised by the owner: *"spotify is limiting the app again after it was running overnight (with no music playing). We
appear to be generating enough activity to trigger their limit still (and now only one version of the app appears to
be running.)"* Issues #29 (Spotify's own reason and wait) and #30 (pause) were already waiting for a requirements
round; they are taken into this one.

**Measured 2026-10-29 (not reasoned)**:
- **The only caller was Machine 2.** This PC: its old `spotify-now-playing` container exited 10 days earlier; no app
  process running.
- **One poll is one Spotify request.** The pinned connector (`6065ce5c`, `src/read.ts`) answers `getNowPlaying` with a
  single `GET /me/player`; it refreshes the token about once an hour. So the 3 s poll is **~1,200 requests an hour,
  ~28,800 a day, whether or not anything is playing**. Nothing slows it while idle; only a refusal does
  (`src/pollBackoff.ts`). The scheduled jobs are small beside it: liked set ~12 requests and the label sweep up to
  ~50, each every 6 h.
- **The refusal is a quota, not the 30-second limit.** One direct request at 12:55:17Z: `429`, reason
  `QUOTA_EXCEEDED`, `Retry-After: 5923` (until ≈ 14:34:00Z). The token refresh before it returned no new refresh token.
- ⚠️ **Observed twice, not established**: both measured lockouts end at ≈ **:34:03** (10-23 → 22:34Z; 10-29 →
  14:34Z), consistent with a quota that resets at fixed times (perhaps every 8 h), not a fixed wait after the last
  request. If so, retrying during a lockout does not extend it but wastes requests, and the size of the quota per
  window is unknown. Two points; a third lockout would test it.
- **The poll could run for months at 3 s without a refusal** (until 2026-10-22). Either Spotify lowered the quota or
  extra traffic crossed it; which is **not known**.

**What slower idle polling would cost** (from the code; to be measured in Functional Design): while a track is playing
the 3 s cadence must stay, since skip confirmation reads the incoming track's first sample at 3 s
(`src/playback/skipDrain.ts`) and the classifier records the gaps between samples. Slowing only while **nothing is
playing or playback is paused** means the first track of a new session is first seen up to one idle interval late: a
rule acting on that track acts that much later, and its play is observed from a later point.

## Question 37 — Polling while nothing is playing

A) **Slow down when idle**: after **2 minutes** of *nothing playing* or *paused*, poll every **30 s**; return to 3 s on
the first sample that shows a track playing. Idle traffic falls ~10× (~1,200 → ~120 requests an hour). The 3 s
cadence while playing is unchanged. The status bar's Spotify indicator says the app is polling slowly while idle, so
a late start is explained ⭐ *recommended*

B) The same, at **15 s** while idle (~240 an hour; a new session is seen within 15 s)

C) **Slow down everywhere**: a 5 s poll at all times (~720 an hour); simpler, but changes the cadence the classifier
and skip confirmation were measured at

X) Other (please describe after [Answer]: tag below)

[Answer]: **X** (owner, 2026-10-30): *"Lets stretch the baseline poll period to 5 seconds for now and see how that does. create a work item to add a state sensitive polling routine (30s when idle or when the web app is not being served to a client machine, 5 seconds when the web app is connected to a client and not idle)."* The 5 s baseline is done now; the state-sensitive routine is issue **#35**, with its open points (the no-client-while-playing case, what counts as connected, idle detection, measurement) for its own requirements round.

## Question 38 — Spotify's reason and wait (issue #29)

A) **Ask once, then wait exactly**: on a rate-limit refusal from the connector, the app makes **one** direct Web API
request to read the status, `Retry-After` and `reason`, then sends **nothing** to Spotify (poll, enrichment, liked set,
label sweep) until `Retry-After` has passed, and tries again once. At most one extra request per refusal. Without a
`Retry-After`, the existing schedule (30 s … 10 min) applies. The Spotify indicator's detail and Diagnostics show the
reason and the time: *"Spotify quota exceeded; Spotify asks us to wait until 10:34 (1 h 39 min)."* ⭐ *recommended*

B) **Show only**: read and show the reason and wait, but keep the current backoff schedule

C) **Neither**: keep today's behaviour

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-16, question prompt: *"Pause + Q38 together"*, after asking for a pause: *"we do still have the issue of Spotify locking us out if we let the site keep pinging their servers (even with the longer timeouts). I think the easiest way to address this short term is to add the ability to stop/start the spotify connection (right now I have to stop the whole container)"*). Built with Question 39 in one unit (Units Question 9 = A).

## Question 39 — A pause control (issue #30)

With Question 38 = A, the app stops all Spotify requests during a lockout by itself, which was #30's main reason
(today the only way is stopping the container, which also stops the page, Settings and backups).

A) **Defer #30**: keep it open as an enhancement; Question 38 covers lockouts. Revisit if a pause is wanted for
another reason ⭐ *recommended*

B) **Build it too**: *Pause / Resume* on Diagnostics stops all Spotify requests while the container keeps running; the
Status light says nothing is being recorded; it resumes only by hand and survives a restart (kept in `state/`, like
the automation kill switch)

X) Other (please describe after [Answer]: tag below)

[Answer]: **X** (owner, 2026-12-16), building #30 after all. Its parts, in the owner's words from the question prompt:
- **Build it**, with Question 38 (*"Pause + Q38 together"*).
- **How it ends**: *"So if the connection gets shut down by spotify then we should use the timer (though the manual button should be able to override)."* Read as: a refusal with a `Retry-After` pauses the app **automatically until that time** (Question 38 A), and the **button overrides** it. A pause the owner starts by hand ends by hand. ✅ *Confirmed 2026-12-16:* "override" covers both directions (*Resume now* ends Spotify's wait early; *Pause* keeps the app paused after the wait ends). Whether a **manual** pause survives a restart is not answered: Question 40.
- **Where**: the **Spotify indicator's pop-up** in the status bar (keep the primary screen clean); Diagnostics shows the same state.

## Question 40 — Does a manual pause survive a restart? (added 2026-12-16)

Question 39's answer says how a pause ends, but not what a container restart or an image update does to a pause
started by hand.

A) **It survives**: the pause is kept in `state/` (like the automation kill switch), so a restart or an update stays
paused until *Resume*. Spotify's own wait (Question 38) is kept there too, so a restart during a lockout does not send
a request that is bound to be refused ⭐ *recommended*

B) **A restart resumes**: simpler, but a reboot or an update quietly undoes the pause

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-16: *"yes, approve all three and start U12 design"*, approving Question 40 = A, the two-way reading of "override" in Question 39, and FR-83…85 including FR-85).

---

## Play-history accuracy round — issue #41 (added 2026-12-22)

**Why**: the owner (2026-12-22): *"lets address #41 and #42... the goal is to keep our play history as accurate as
possible."* #42 is a fix (BR-8.1 already specified it; branch `fix-isrc-recovery`). #41 changes **which plays are
recorded**, so it re-enters Inception (owner, question prompt: *"New unit via Inception"*).

**What #41 is.** The catch-up (`RecentlyPlayedBackfill`, at startup and, since U12, after every Resume) inserts each
`recently-played` entry unless the same track **ended within 60 s** of its `played_at` (`hasPlayNearEnd`). That rule
assumes Spotify's `played_at` is the moment the track finished. On 2026-12-21 it was not: two entries carried **one
identical `played_at`**, 59 minutes after the live record. One duplicated a live play; the other was a track that sat
at 0 s, paused, and never played. Both were inserted (plays 2417, 2418) on 2026-12-22.

**Measured across the whole history** (Machine 2's backup of 2026-12-22T15:25Z, read-only copy: 2,378 plays, 223
backfilled). Each backfilled play was compared with the live plays around it:

| Reading | Plays | Evidence |
|---|---|---|
| Wrong: a late, batched stamp | 2417, 2418 | One identical `played_at` for two tracks; the app was polling at the time (no `observation_gap`) |
| Wrong: Spotify contradicts what the app watched | 259 | A **different** track: its implied span (02:03:52–02:07:18, 2026-09-07) lies inside live play 258 of another track, seen in 62 samples |
| Wrong: one listen recorded twice | 2299 | The last 34 s of live play 2244 of the same track, which closed `pause-idle` at 86 of 120 s; it ends 152 s after that close |
| Plausibly genuine | 90 | A **different** track from live play 71; it fits the track played after 71 while the app was down (live recording stopped at 23:23:00) |
| Unclear | 72 | Spotify's end (14:08:52, 2026-08-26) falls 73 s after the app's first start, while it watched another track; either Spotify's record is wrong, or the track played before the start and was stamped late |
| Plausibly genuine repeats | 1135, 1252, 1253, 1494, 1506, 1881, 2035, 2215 | The same track 1–5 h after a live play, with the app apparently down (live recording resumes right after) |

⚠️ *Corrected 2026-12-22, during U14's Functional Design*: this table first said 259 duplicated live play 258 (same track,
1.9 s) and that 90 was very likely one listen recorded twice. **Both wrong**: a query's *same track* mark was read
off the candidate's own row. Re-measured by track id, ISRC and title, as above. No historical row is a 60 s duplicate.

So 4 of 223 backfilled rows are wrong (2417, 2418, 259, 2299) and 72 is unclear, in two shapes (Spotify contradicting
what the app watched, the continuation of a paused play), and a rule must not reject the 9 plausible genuine plays
(the 8 repeats and 90). ⚠️ A **wider tolerance** cannot separate them: play
1252 is a plausible repeat 52 minutes after its live play, while 2418 is a duplicate 59 minutes after.

**What decides it**: whether the app was **watching** when the track ended. When the poll was answering, the live
record is the better witness, and a `recently-played` entry it did not see is a contradiction, not a missed play. The
catch-up exists for time the app was **not** watching. Since U12, `observation_gap` records when a **running** app was
not watching. It does **not** record time the app was not running: an orderly stop leaves no row, and nothing records
a start. That has to be added for the rule to work (Functional Design).

## Question 41 — When is a `recently-played` entry a listen the app missed?

A) **Only when the app was not watching.** The catch-up inserts an entry only if the app was **not observing** when
the track ended: stopped, paused, waiting out Spotify, or failing to poll. When the app was watching, the entry is
rejected. Two more cases are rejected wherever they fall: the same track ended live within 60 s (today's rule), and
the **continuation of a live play** of the same track that closed stopped or idle, where the time fits what was left
of it. The app then records when it is not running (a start, and an orderly stop), so *not watching* is known for
every moment. Against the measured cases: rejects 2417, 2418 and 259 (watched; *259 corrected from "60 s"*) and 2299
(continuation); keeps the 8 repeats and 90 (the app was down) ⭐ *recommended*

B) **A wider tolerance**: the same track within 90 minutes of a live play is a duplicate. Simple, but it drops genuine
repeats (1252, at 52 minutes, would be lost) and still misses a late stamp beyond 90 minutes

C) **A only for the future**: as A, but without recording when the app is not running. Until U12 nothing recorded
watching either, so the rule could not tell for older periods

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): only when the app was not watching; plus the 60 s duplicate and the continuation of a paused live play; the app records when it is not running.

## Question 42 — The rows already recorded wrongly

The owner has decided they are **removed** (question prompt, 2026-12-22: *"with so few impacted records lets remove
them to keep things simple (instead of having to deal with more records that "don't fit" the labelling model)"*). That
overrides CONTRIBUTING's rule *play rows are never deleted or relabelled to tidy a display*, so the rule gains a
written exception, and Question 41's rule cannot be run over the old history as it stands, because *watching* was not
recorded before U12.

A) **A list, approved by row, removed by a migration.** Functional Design lists each candidate with its evidence
(starting from the table above: 2417, 2418, 259, 2299; 72 only if the evidence firms up; *90 removed from this list
2026-12-22, see the correction above*). The owner approves the
list. A migration deletes exactly those rows and their observations, with the automatic before-change backup (U10),
on Machine 2's database only. The local fallback copy in `data/` is not touched. CONTRIBUTING's rule becomes: *never
deleted, except rows the owner has approved as recorded in error, through a migration with a before-change backup*
⭐ *recommended*

B) **Only the certain ones**: 2417, 2418, 259 (seen to be wrong), leaving 2299 *(90 was listed here too; corrected 2026-12-22)*

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): an approved list, removed by one migration with the before-change backup, on Machine 2's database only; `data/` here untouched; CONTRIBUTING's rule gains the written exception.

## Question 43 — What happens to an entry the rule rejects?

The `recently-played` window holds the last 50 plays, so an entry not kept is gone for good.

A) **Count and log it, keep nothing**: the catch-up's log line gains *N rejected (watched / continuation /
duplicate)*. Simple, and in line with the owner's preference for no records that do not fit the model
⭐ *recommended*

B) **Keep it apart**: rejected entries go to a separate table (never a play, never in counts or exports), so a better
rule could re-judge them later. The project's *store observations, derive judgements* pattern, at the cost of one more
table

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): count and log, keep nothing.
