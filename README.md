# LongTalk

**A browser video meeting room with no time limit.** Send a link, and friends join from a desktop or phone browser: no app, no sign-up and no 40-minute cut-off. It runs on Cloudflare Workers, Durable Objects and the Cloudflare Realtime SFU.

**Live:** https://longtalk.genelee-pro.workers.dev

![LongTalk home page](docs/screenshots/home.png)

## What it does

- **Audio, video and screen sharing** through a selective forwarding unit (SFU), with TURN fallback for strict networks, automatic reconnection, and simulcast layers that adapt to bandwidth.
- **Host controls:** waiting room, mute, spotlight and pin, breakout rooms with a countdown, polls, a timer and an agenda bar, and a searchable participant panel for larger rooms.
- **Annotation and whiteboard:** people draw on a shared screen or a whiteboard, synced live, and late joiners replay what is already there; export to PNG or PDF.
- **Chat, files and in-browser recording:** chat with private messages and file uploads (stored in R2), reactions and raised hands; local recording that composites the layout and mixes the audio in the browser, with a visible recording notice for everyone.
- **Remote control (experimental):** a Tauri desktop agent shares a participant's screen and, with explicit consent, hands mouse and keyboard control to another person in the room.

The UI is available in English and Traditional Chinese, and can be installed as a PWA.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript (strict), Vite, styled-components, react-router |
| Backend | One Cloudflare Worker (plain `fetch`, also serves the static assets), Durable Objects, D1, R2 |
| Media | WebRTC, Cloudflare Realtime SFU and TURN, MediaPipe (background blur) |
| Accounts | Optional; passkeys only (WebAuthn), sessions stored hashed in D1 |
| Desktop agent | Tauri v2 (Rust) |
| Testing | Vitest, Playwright (cross-browser and multi-browser end-to-end), axe, Lighthouse, oxlint |

## Architecture

```mermaid
flowchart LR
  A[Browser A] -- WebSocket: room state --> W[Worker]
  B[Browser B] -- WebSocket: room state --> W
  W --> R[RoomDO: one Durable Object per room]
  A -- SFU calls with session token --> W
  W -- checked proxy --> S[Cloudflare Realtime SFU]
  A <-- WebRTC media --> S
  B <-- WebRTC media --> S
  W --> D[(D1: accounts, meetings)]
  W --> F[(R2: chat files, backups)]
```

- **RoomDO is the single source of truth.** Membership, roles and permissions (who may mute whom, record, annotate or take control) are decided on the server; the frontend only renders buttons.
- **The browser never holds SFU or TURN secrets.** Every SFU call goes through a Worker proxy that checks the member's session token, that the SFU session belongs to that member, and that pulled tracks were published in the same room. CI fails if a secret appears in client code or the built bundle.
- **Media sits behind one interface** (`src/media/MediaTransport.ts`), so components never touch `RTCPeerConnection` or the SFU API directly.

## Engineering highlights

- **SFU instead of a peer-to-peer mesh.** Each person uploads one stream and the SFU forwards it, so upload cost does not grow with the size of the room. Clients subscribe only to the people who are visible or speaking, and a usage Durable Object tracks this month's SFU egress so the app drops to lower quality, then refuses new video, before the free tier runs out.
- **Fixing video in rooms of three or more.** When people joined a few seconds apart, some cameras never reached the others. Logging every SFU call from 3–5 headless Chromes on production showed that a track was announced to the room before its sender had sent any packets; pulling it stalled the subscriber for about 8 seconds and then failed. The transport now reports a track only once packets flow, and subscriptions and publishes retry with backoff. A scripted fake SFU that enforces the real negotiation rules reproduces the race in unit tests, and an end-to-end test joins three browsers 3 seconds apart.
- **Chat that works with Chinese input methods (IME).** With Chinese input, Enter picks a character rather than sending. An Enter during composition, or within 200 ms after `compositionend` (Safari fires the events in a different order), does not send; on touch-first devices Enter always makes a new line.
- **Reconnection that survives real networks.** The room WebSocket reconnects with jittered backoff and detects dead sockets through missed heartbeats; on ICE failure the media session is rebuilt with fresh TURN credentials, then republished and resubscribed.
- **Remote control designed from a threat model.** Control needs an explicit consent dialog on the controlled machine, shows a red border and a stop button, and pressing Esc three times ends it. Input batches are tied to a grant, sequence-numbered and rate-limited by the room, and the agent's token stays in Rust memory and never reaches its web view.

## Getting started

Requires Node.js 22 or later.

```bash
npm ci
npx wrangler d1 migrations apply longtalk --local   # local D1 tables, first run only
npm run dev
```

Local secrets go in `.dev.vars` (not committed). Without them the app runs, but media cannot connect. The Worker reads:

| Name | Purpose |
| --- | --- |
| `REALTIME_APP_ID`, `REALTIME_APP_SECRET` | Cloudflare Realtime SFU app |
| `REALTIME_TURN_KEY_ID`, `REALTIME_TURN_KEY_API_TOKEN` | Short-lived TURN credentials (falls back to STUN only) |
| `ADMIN_TOKEN` | Password for the `/admin` page |
| `TURNSTILE_SECRET_KEY` (optional) | Cloudflare Turnstile bot check, with `TURNSTILE_SITE_KEY` in `wrangler.jsonc` |
| `IP_HASH_PEPPER` (optional) | Pepper for hashing client IPs used in abuse limits |

Deployment is described in [`DEPLOY.md`](DEPLOY.md).

## Testing and CI

```bash
npm run lint        # oxlint, plus checks for hard-coded text and colours, and for secrets in client code
npm run typecheck
npm test            # Vitest unit and component tests
npm run build
npm run budget      # JS budget: home page <= 150 kB, room page <= 350 kB gzip
npm run test:ui     # Playwright against a local build
npm run test:e2e    # Playwright against a deployed preview (needs the SFU secrets)
```

GitHub Actions on every pull request:

- **CI** (required to merge): dependency audit, lint, type check, unit tests, build and the JS budget.
- **UI checks:** axe and keyboard accessibility checks, a Lighthouse accessibility score of at least 0.95, and visual regression screenshots.
- **Preview:** each PR deploys its own Worker, smoke-tests it and runs a multi-browser interop test through the real SFU.
- **Desktop agent CI** (when the agent changes): builds and unit-tests the Tauri agent on Windows, macOS and Linux.

Merging to `main` deploys to production, followed by a smoke test.

## Project status

A personal project used with friends. The planned milestones are implemented, except cloud recording, transcripts and AI summaries, multi-tenancy, and the 25- and 50-person load tests, which were deliberately skipped to stay within free tiers. Rooms are capped at 25 people, but that size has not been load-tested.

Several media features still await testing on two real devices (for example, desktop-to-phone video, TURN on strict networks and Safari screen sharing). The remote-control agent's macOS and Linux builds are compiled and unit-tested in CI but have not yet run on real machines. Progress is tracked in [`docs/NEXT.md`](docs/NEXT.md) and [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Documentation

Planning and design documents in docs/ are written in Chinese, the working language of the project.

- [`docs/PRD/`](docs/PRD/README.md): product requirements, competitive analysis and 11 epics
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/adr-001-media-layer.md`](docs/adr-001-media-layer.md), [`docs/adr-002-e2ee.md`](docs/adr-002-e2ee.md): architecture and decisions
- [`docs/ROADMAP.md`](docs/ROADMAP.md), [`docs/NEXT.md`](docs/NEXT.md): build order and current position
- [`RULES.md`](RULES.md), [`DEPLOY.md`](DEPLOY.md): code conventions and deployment

Built spec-first with AI coding agents (Claude Code); every change goes through review, tests and CI.
