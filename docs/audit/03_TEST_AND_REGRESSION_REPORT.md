# 03 · Test and regression report

## Commands executed in this audit (commit 49608f1, clean tree)
| Command | Result | Passed | Failed | Skipped | Duration | Notes |
|---|---|---:|---:|---:|---|---|
| `npm run typecheck` | PASS | n/a | 0 | n/a | 13 s | shared build, backend and frontend `tsc` |
| `npm test -w @metamate/backend` | PASS | 136 | 0 | 0 | 24 s (runner 20.6 s) | 15 files, 20 suites, offline with mocks |
| `npm run lint -w @metamate/frontend` (oxlint) | PASS | n/a | 0 errors | n/a | 3 s | **18 warnings**: mostly `set-state-in-effect`, 2 `only-export-components`, 1 `exhaustive-deps` (`ExpertHandoffPanel.tsx:38`) |
| `npm run build` | PASS | n/a | 0 | n/a | 22 s | Warning: `DemoRoomPage` chunk 674 kB > 500 kB |
| `GET /api/health` (local) | PASS | n/a | n/a | n/a | <1 s | `database: up` |
| `recoverStaleSessions.ts` (dry run) | Ran | n/a | n/a | n/a | about 5 s | 1 stale: `2f244379` IN_PROGRESS, room missing. **Not applied.** |
| Hyperbrowser `sessions.list({status:'active'})` (read-only) | Ran | n/a | n/a | n/a | <2 s | 0 active |

There is no lint script for backend or shared, and **no frontend test runner or frontend tests**.

## Live runs executed earlier today by Dev A (same code as 49608f1 apart from documentation)
| Run | Providers | Result |
|---|---|---|
| J1 (UI journey, session `ff02ea5b`) | Hyperbrowser, Groq, Gemini, LiveKit, Kokoro | 11/12. The script stopped because the agent auto-escalated "sort by price" (a behaviour finding, not a crash). The session was ended through `runtime/end`. |
| J2 (UI journey, session `49bcdadf`) | Same | **19/19 PASS.** Speech was typed, not spoken. Audio was proved only by an `<audio>` element being attached. |
| Forced re-learn, Swag Labs | Hyperbrowser, Gemini | Learned: 11 items, 2/0 pages, about 30 s |
| Dev B live suites (reported, not re-run) | journey 8/8, voice 3/3 | Per the Dev B Phase 4 report |

## Coverage by functionality
| Area | Unit tests | Live tests | Gap |
|---|---|---|---|
| Contracts, envelope | `contracts.test.ts` | none | none |
| Browser policy / allow-list | `browserPolicy.test.ts` | journey | Login screen exposure not covered |
| Conversation guards, triggers | `conversationGuards`, `escalationTriggers` | journey | **"price" wording false positive** (J1) not covered |
| Escalation auth (join keys, assignee) | `escalationAuth.test.ts` | J2 | none |
| Handoff coordinator, handback, messages | 3 files | journey, J2 | Restart mid-handoff |
| Notification (calendar) | `expertNotification.test.ts` (mocked) | P3 (reported) | Real inbox delivery for the demo expert |
| Follow-up scheduler | `followUpScheduler.test.ts` | P3 | none |
| Learning | `productLearning.test.ts` (mocked browser/AI) | J2 | Products other than Swag Labs |
| Analytics | `analytics.test.ts` (pure) | J2 | Overview service has **no unit tests** |
| Stale sessions | `staleSessionCheck.test.ts` | dry run | none |
| TTS / voice audio | `tts.test.ts`, `voiceAudio.test.ts` | voice suite (fixture PCM), `test:kokoro` | **Real microphone**, echo, barge-in |
| Session routes (create/join/start/end/list) | **none** | J2 | No automated regression for Dev A routes |
| Frontend | **none** | J2 (Playwright script in scratchpad, not committed) | Every UI regression is manual |

**Tests outside `npm test`:**
- `test:live` (journey, voice, ttsProviders, audioFailed).
- `test:kokoro`.
- `ttsProviders` is additionally gated by `RUN_GEMINI_LIVE_TESTS=true`.
- The journey suite uses a **mocked TTS fixture**.

## Regression audit (Phase 3/4 against earlier phases)
| Risk | Evidence | Verdict |
|---|---|---|
| Status moving backwards | CAS transitions in `sessionStore`; `alreadyDone` in `endDemo` | Code evidence OK |
| Duplicate Start / duplicate agent | `startBrowserSession` dedupes per session (`starting` map) | OK per session; not live-tested with a double click |
| Multiple browsers / new session while the slot is busy | No global lock | **RISK, not tested** |
| End during browser startup / AI / TTS / escalation | `stopAgent` + epoch + `handoffs.clearSession` | Code evidence; **not live-tested** |
| End during analytics | Analytics async; "never overwrites an AI report" | Code evidence |
| Late AI responses after completion | Epoch / quiet flags | Not verified |
| Late expert join | Coordinator "late join" (DECISIONS #23) | B-live reported |
| Duplicate accept / simultaneous handback | `accept` is a pre-flight; `handBack` idempotent | Unit-tested |
| Timers surviving session end | `clearSession` in cleanup | Code evidence |
| Learning during an active call | Shares the Hyperbrowser slot | **RISK** (operational rule: don't learn during a demo) |
| Stale browser locks | `starting.delete` in `finally` | OK |
| Repeated analytics / stuck pending | Shared in-flight generation; GET re-triggers | J2 OK |
| Partial learning losing pages | Replace on success only | Unit-tested |
| Voice failure blocking expert-join detection | Presence from room events, independent of voice | Code evidence |
| Phase 3 preserved after the Phase 4 merge | J2 steps 10–15 | **VERIFIED LIVE** |

## Live tests requiring approval (not run in this audit)
| Command | Providers | Time | Quota | DB side effects | Notifications | Exclusive Hyperbrowser |
|---|---|---|---|---|---|---|
| `npm run test:live -w @metamate/backend` | Hyperbrowser, Groq, Gemini, LiveKit, Kokoro (voice) | about 8–12 min | Several Groq chats, a few Gemini calls, 3–4 browser sessions sequentially, LiveKit minutes | Creates and cleans up its own fixture | Calendar only if `TEST_ATTENDEE_EMAIL` is a real address | **Yes** |
| `npm run test:kokoro -w @metamate/backend` | Local only | about 1–2 min | none | none | none | no |
| Manual real-mic rehearsal (08, tests 8–10) | All | 10 min | Low | One session row | Calendar invite to the demo expert | Yes |

Recommendation: run only `test:kokoro` (free) after any `npm install`, and the manual mic rehearsal. Do not re-run `test:live` unless backend AI code changes.
