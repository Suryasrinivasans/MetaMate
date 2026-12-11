# Integrations (Dev B): final provider architecture

| Capability | Provider | Where | Notes |
|---|---|---|---|
| Cloud browser | Hyperbrowser + Playwright (CDP) | `hyperbrowserClient`, `browserAutomationService` | Free plan: **one active session at a time**. Live suites run sequentially. |
| Product learning, screenshots, analytics | Gemini (`GEMINI_MODEL`, fallback `GEMINI_FALLBACK_MODEL`) | `aiProviderClient` | `v1beta` API; free-tier 429s fall back to the lite model. |
| Conversation, intent, planner | Groq (`GROQ_CHAT_MODEL`, `openai/gpt-oss-20b`) | `aiProviderClient`, `conversationService` | JSON mode, `reasoning_effort: low`, retried on invalid JSON. |
| Speech-to-text | Groq Whisper (`GROQ_STT_MODEL`) | `aiProviderClient.groqTranscribe`, `voiceService` | Energy VAD segments utterances; verified with TTS->STT round trip. |
| **Text-to-speech** | **Local Kokoro-82M** (`kokoro-js`, ONNX q8, CPU, voice `af_heart`, 24 kHz) primary; **Gemini TTS** optional fallback | `kokoroClient`, `ttsClient`, `voiceService` | Runs inside the backend process. No cloud TTS key needed. See below. |
| Room audio/video | LiveKit Cloud via `@livekit/rtc-node` | `livekitAgentClient`, `livekitScreenPublisher`, `voiceService` | Native screen track (CDP screencast -> jpeg-js -> `VideoSource`) and agent voice track. |
| Calendar | Google Calendar OAuth | `calendarClient`, `teamAvailabilityService` | Free/busy, event creation with invites. |
| Expert notification | Google Calendar invite (same OAuth, no extra cost) | `expertNotificationService` | "Join live demo now" event, assigned expert as the only attendee. Fallback: `dev:invite` CLI. |

## TTS design (local Kokoro)
- **Decision:** TTS runs locally in the backend process (`kokoro-js` 1.2.1, Apache-2.0; model `onnx-community/Kokoro-82M-v1.0-ONNX`, Apache-2.0). No paid or quota-limited TTS API in the default path. OpenAI TTS was removed entirely (code, env, tests).
- **Env:** `TTS_PROVIDER=kokoro`, `TTS_FALLBACK_PROVIDER=gemini|none`, `KOKORO_MODEL`, `KOKORO_DEVICE=cpu`, `KOKORO_DTYPE=q8`, `KOKORO_VOICE=af_heart`.
- **Lifecycle:** the model loads once (`warmupKokoro`, started at server boot and awaited, up to 120 s, by `startDemo`) and is reused. Synthesis is serialized through a bounded queue (8). `GET /api/tts/status` reports `state` (idle|loading|ready|failed), init time, request counts. After the first download it works fully offline (verified with a dead proxy and `HF_HUB_OFFLINE=1`).
- **Audio path:** Float32 24 kHz -> Int16 (scaled only if peak > 0.98, no clipping) -> sentence-by-sentence into the existing LiveKit agent `AudioSource`; sentence N+1 is synthesized while N plays. A new prospect utterance bumps the epoch, so stale sentences are dropped.
- **Failure handling:** per-provider timeout (Kokoro 30 s, Gemini 20 s); a failed provider enters a cooldown (60 s quota/429, 5 min otherwise) so rate-limited providers are not hammered; empty audio counts as failure. If every provider fails, the text reply is still delivered and `agent:audio-failed` (`{ message, providers }`) is published; success is never reported for silent output. Replies are capped at 400 chars and cached per session (20 entries).
- **Benchmark (12-core win32-x64, CPU only):** q8 model download **92 MB** (plus tokenizer/voice files, <1 MB); cold init including download 126 s once; warm init **3.7-4.1 s**; warm synthesis **2.3-5.4 s per sentence for 2.1-4.2 s of audio (about 1-1.5x real time)**; RSS 267 MB after init, about 370 MB after synthesis. **The <2 s warm-latency target is NOT met on CPU.** Mitigations: sentence pipelining (first audio after the first sentence only), short replies (about 40 words), cache. fp32 (192 MB) was not adopted.
- **Setup (once per machine, before the demo):** `npm install`, then `npm run kokoro:setup -w @metamate/backend`. It repairs two npm install gaps (missing `onnxruntime-common`, blocked native-binary install script), downloads the model and times two utterances. If `npm install` fails on `kokoro-js`, use `npm install kokoro-js@1.2.1 -w @metamate/backend --install-strategy=nested`. Model cache lives under `node_modules` (git-ignored) and is lost if `node_modules` is deleted.
- **Any `npm install` undoes the setup repair and can wipe or truncate the model cache** (seen 2026-12-11: `Cannot find package 'onnxruntime-common'` plus a 15 MB partial `model_quantized.onnx`; the full q8 file is 92,361,116 bytes). Before installing, copy `backend/node_modules/kokoro-js/node_modules/@huggingface/transformers/.cache/onnx-community` somewhere outside the repo (a copy is kept at `%USERPROFILE%/.cache/metamate-kokoro` on the demo machine); afterwards copy it back and re-run `npm run kokoro:setup`. Durable fix proposed to Dev A: add `"onnxruntime-common": "1.21.0"` (matches `onnxruntime-node` 1.21.0) to the backend dependencies so a fresh install resolves it.
- **Fallback:** Gemini TTS (`TTS_FALLBACK_PROVIDER=gemini`, free tier returns 429 under load). Piper was the planned alternative if `kokoro-js` had failed; not needed.
- **Tunnel:** the backend is meant to run locally for the demo. Exposing it to a remote frontend needs a tunnel (e.g. ngrok or cloudflared) configured by the operator; nothing creates one automatically. Credentials stay in `backend/.env`.

## Expert escalation and notification
- **Flow:** escalation -> `pickOwnerNow` (role from `ROLE_FOR_CATEGORY`, AVAILABLE status, calendar free/busy when readable) -> Dev A's `createHumanInvitation` (signed, 30 min, this member and session only) -> ASSIGNED -> agent goes quiet and says it is *inviting* the expert -> `notifyExpert` in the background. One live handoff per session (`handoffCoordinator`); duplicate triggers return the active escalation.
- **Channel:** a Google Calendar event (now to +30 min) with the expert as the only attendee; Google emails the invite. The description holds the trigger question, product, prospect name, current page and the personal join link. No new package, credential or paid service.
- **Honesty:** `SENT` only when Google returns an event id; otherwise `FAILED`, `UNCONFIRMED` (no answer in 10 s), `NOT_CONFIGURED` or `SKIPPED_TEST_ADDRESS` (example.com/.org/.net, .test, .invalid, .localhost, malformed). The agent never says the expert was notified or has joined. The outcome is logged and stored in `session_events` as `escalation:notification` `{ escalationId, channel, status }`, **never with the link**.
- **Fallback (operator on the demo machine):** `npm run dev:invite -w @metamate/backend -- <sessionId> <assignedTeamMemberId>` (member id from `GET /api/demo-sessions/:id/escalations`, with `Authorization: Bearer <OPERATOR_API_KEY>` when that key is set). Requires `SESSION_JOIN_SECRET` in `backend/.env`; without it the dev secret is per-process, so links also break when the backend restarts.
- **Trade-off:** the demo calendar's owner can read the link in the event description. Accepted for the hackathon; the link expires after 30 min and only works for that expert while the session is live.
- **Testing:** unit tests mock the calendar. Seeded team members use example.com and are never emailed; for a live run give one team member a real team inbox (never a customer address).

## Analytics
- Generated once when a session ends (best effort, never blocks ending). Recorded facts never depend on the AI: duration, escalation count, prospect questions, pages the agent opened and questions nobody could answer (UNAVAILABLE escalations). Gemini adds the summary, outcome and feedback; if it fails the report is still saved with `summary = "AI summary unavailable: only the recorded metrics are shown."` and never overwrites an earlier AI report. A session where the prospect never spoke skips the AI (`"No conversation was recorded in this demo."`).
- `GET /api/demo-sessions/:id/analytics` (alias `/api/sessions/...`): 200 `DemoAnalytics`, or 404 `ANALYTICS_NOT_READY`. For an ended session with no report (e.g. backend restarted first) the GET starts generation in the background, so polling every 3-5 s gets it. `POST .../analytics/generate` regenerates; concurrent calls share one generation. Escalation reasons, assignee and outcomes come from `GET /api/demo-sessions/:id/escalations`.

## Product learning
- `POST /api/products/:id/learn` `{force?}`: 202 `{started:true}` (runs in the background), 200 `{reused:true, items}` when already learned (no browsing, no AI), 409 `LEARNING_IN_PROGRESS`. `?wait=true` learns synchronously (dev CLI, tests). Poll `GET /api/products/:id/knowledge/status` -> `{learningStatus, lastLearnedAt, knowledgeCount, partial}`.
- At most 5 pages. A page the AI cannot analyse is skipped (`partial: true`, coverage stored in each learned row's `metadata.coverage`); a failed overview keeps the page knowledge; nothing learned ends `FAILED` and leaves stored knowledge untouched. The test-account username and password are redacted before storing. The browser is always closed.

## Stale sessions after a restart
Agent, browser and handoff state live in the backend process, so a restart mid-call leaves the session row non-terminal. `npx tsx src/scripts/recoverStaleSessions.ts` (from `backend/`) lists sessions unchanged for 30+ min and checks their LiveKit room; only a missing or empty room counts as stale (anyone present, the agent included, keeps it). Dry run by default; `--apply` marks stale ones `FAILED` (`RUNTIME_LOST`) through Dev A's `failDemoSession` and deletes nothing. Products stuck in `LEARNING` are reported only.

## Screen share
Native LiveKit track is primary; the Hyperbrowser live-view URL is a labelled fallback (`ScreenShareInfo.mode`), never stored.

## Resource cleanup
`endDemo` is idempotent: stops voice, stops the CDP screencast, disconnects the agent from the room, closes the browser and Hyperbrowser session. The LiveKit native runtime keeps a Node process alive until `dispose()` is called, so live tests call `dispose()` in teardown instead of relying on forced exit; the long-running server intentionally keeps it.

## Tests (what each suite really proves)
- `npm test -w @metamate/backend`: unit tests, no network. TTS providers, the calendar, escalation side effects and the learning browser/AI are mocked (injected dependencies); analytics report composition and the stale-session decision are pure functions.
- `npm run test:live -w @metamate/backend`: sequential (Hyperbrowser allows one session), real Hyperbrowser, Groq, Gemini and LiveKit, synthetic data only.
  - **Journey suite:** real providers for conversation/navigation/escalation; TTS is a **mocked fixture** (does not spend quota).
  - **Voice suite:** real LiveKit publication, real Groq STT on a **prerecorded PCM fixture**, and **real local Kokoro** speech. A viewer participant must receive audible (non-silent) agent frames after the question; the test fails if agent audio is missing, a speech failure is recorded, or Gemini TTS was used.
  - **Kokoro suite** (`npm run test:kokoro -w @metamate/backend`): real local model; non-silent 24 kHz audio, model reuse, serialized requests.
  - **`ttsProviders` suite:** Gemini TTS -> Groq STT, opt-in only (`RUN_GEMINI_LIVE_TESTS=true`).
- Live tests read `TEST_ATTENDEE_EMAIL`; no addresses are hardcoded. Teardown waits for the analytics row before deleting session data and calls `dispose()` so the Node process exits by itself (verified: no forced exit needed).
