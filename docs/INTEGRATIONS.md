# Integrations (Dev B): final provider architecture

| Capability | Provider | Where | Notes |
|---|---|---|---|
| Cloud browser | Hyperbrowser + Playwright (CDP) | `hyperbrowserClient`, `browserAutomationService` | Free plan: **one active session at a time**. Live suites run sequentially. |
| Product learning, screenshots, analytics | Gemini (`GEMINI_MODEL`, fallback `GEMINI_FALLBACK_MODEL`) | `aiProviderClient` | `v1beta` API; free-tier 429s fall back to the lite model. |
| Conversation, intent, planner | Groq (`GROQ_CHAT_MODEL`, `openai/gpt-oss-20b`) | `aiProviderClient`, `conversationService` | JSON mode, `reasoning_effort: low`, retried on invalid JSON. |
| Speech-to-text | Groq Whisper (`GROQ_STT_MODEL`) | `aiProviderClient.groqTranscribe`, `voiceService` | Energy VAD segments utterances; verified with TTS->STT round trip. |
| **Text-to-speech** | **OpenAI `gpt-4o-mini-tts`, voice `alloy`, PCM 24 kHz s16le** (primary), **Gemini TTS** (fallback) | `ttsClient`, `voiceService` | See below. |
| Room audio/video | LiveKit Cloud via `@livekit/rtc-node` | `livekitAgentClient`, `livekitScreenPublisher`, `voiceService` | Native screen track (CDP screencast -> jpeg-js -> `VideoSource`) and agent voice track. |
| Calendar | Google Calendar OAuth | `calendarClient`, `teamAvailabilityService` | Free/busy, event creation with invites. |

## TTS design
- Selected by env: `TTS_PROVIDER` (primary) and `TTS_FALLBACK_PROVIDER` (`openai|gemini|none`). Both return 16-bit mono PCM, so the LiveKit pipeline is unchanged; `voiceService` resamples if a provider is not 24 kHz.
- **Development:** `TTS_PROVIDER=gemini`, `TTS_FALLBACK_PROVIDER=none` (saves OpenAI credits). **Final rehearsal and jury demo:** `TTS_PROVIDER=openai`, `TTS_FALLBACK_PROVIDER=gemini`. OpenAI = `gpt-4o-mini-tts`, voice `alloy`, `response_format=pcm` (24 kHz s16le), plain `fetch`, no SDK.
- Bounded: per-provider timeout (OpenAI 15 s, Gemini 20 s), at most one retry and only for 429/5xx/timeout; a failing provider enters a **cooldown** (60 s quota/5xx, 5 min auth/billing) so it is not called on every sentence. Speech input is capped at 400 chars; prompts ask for replies under ~40 words.
- Identical replies are served from a **bounded per-session cache** (20 entries). `getTtsUsage()` exposes counters only (`openaiRequests`, `openaiFailures`, `geminiRequests`, `cacheHits`); keys, prompts and response bodies are never logged.
- If every provider fails the **text reply is still delivered** and `agent:audio-failed` (`{ message, providers }`, additive shared contract) is published and persisted. `getSpeechStats(sessionId)` counts voiced vs failed replies; a silent reply is never reported as success.
- **Automated tests never call OpenAI.** Inside `node --test` the OpenAI client refuses to run unless `RUN_OPENAI_LIVE_TESTS=true`. Real-provider checks are opt-in (`RUN_GEMINI_LIVE_TESTS=true`, `RUN_OPENAI_LIVE_TESTS=true`).
- **Known limitations:** `gpt-4o-mini-tts` is deprecated, shutdown scheduled **2027-01-06** (intentional short-term choice; migrate after the hackathon). Gemini free-tier TTS returns 429 under load. **OpenAI smoke test (one request) returned HTTP 429**: the key authenticates against the API but billing/quota is not usable yet; check credits at platform.openai.com before relying on it. Until then the fallback is Gemini.

## Screen share
Native LiveKit track is primary; the Hyperbrowser live-view URL is a labelled fallback (`ScreenShareInfo.mode`), never stored.

## Resource cleanup
`endDemo` is idempotent: stops voice, stops the CDP screencast, disconnects the agent from the room, closes the browser and Hyperbrowser session. The LiveKit native runtime keeps a Node process alive until `dispose()` is called, so live tests call `dispose()` in teardown instead of relying on forced exit; the long-running server intentionally keeps it.

## Tests (what each suite really proves)
- `npm test -w @metamate/backend`: 40 unit tests, no network. OpenAI is mocked (injected fetch/synthesizers).
- `npm run test:live -w @metamate/backend`: sequential (Hyperbrowser allows one session), real Hyperbrowser, Groq, Gemini and LiveKit, synthetic data only.
  - **Journey suite:** real providers for conversation/navigation/escalation; TTS is a **mocked fixture** (does not spend quota).
  - **Voice suite:** real LiveKit publication (video + agent audio), real Groq STT on a **prerecorded PCM fixture** (`test/fixtures`), agent voice from a **mocked tone fixture**. It proves the LiveKit audio path and fails if no new agent audio frames arrive after the question or if a speech failure is recorded. **It does not validate the real OpenAI-to-LiveKit pipeline.**
  - **`ttsProviders` suite:** real TTS -> real STT, opt-in only (flags above).
- Live tests read `TEST_ATTENDEE_EMAIL`; no addresses are hardcoded. Teardown waits for the analytics row before deleting session data and calls `dispose()` so the Node process exits by itself (verified: no forced exit needed).
