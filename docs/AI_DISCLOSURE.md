# AI services and external dependencies

| Component | Used for | License / terms | Runs |
|---|---|---|---|
| Kokoro-82M (`onnx-community/Kokoro-82M-v1.0-ONNX`, q8) | Agent voice (TTS) | Apache-2.0 open weights | Locally, CPU, offline after download |
| `kokoro-js` 1.2.1 (+ `@huggingface/transformers`, `onnxruntime-node`) | Kokoro runtime | Apache-2.0 / MIT | Locally |
| Gemini (`gemini-3.5-flash`, lite fallback) | Product learning, screenshot analysis, analytics; optional TTS fallback | Google Gemini API terms | Cloud |
| Groq (`openai/gpt-oss-20b`, `whisper-large-v3-turbo`) | Conversation, intent, speech-to-text. The `openai/` prefix is only a Groq model id; no OpenAI API is called | Groq terms | Cloud |
| Hyperbrowser + Playwright | Cloud browser the agent drives | Vendor terms | Cloud |
| LiveKit Cloud (`@livekit/rtc-node`) | Room audio/video | Vendor terms | Cloud |
| Google Calendar API | Free/busy and follow-up events | Google API terms | Cloud |

Notes
- **Hardware for local TTS:** about 400 MB RAM, any modern multi-core CPU; measured 12 cores, warm synthesis about 1-1.5x real time (2.3-5.4 s per sentence). Download 92 MB once.
- **Local-backend decision:** TTS needs the model in-process, so the backend runs on the demo machine; a remote frontend needs an operator-configured tunnel (not created automatically).
- **Fallback:** Gemini TTS if Kokoro fails (`TTS_FALLBACK_PROVIDER`); if both fail the text is shown and `agent:audio-failed` is emitted.
- Spoken output is synthetic speech and the agent is an AI; the UI should present it as such. Test data is synthetic. No credentials are committed.

UI assets and AI assistance (UI revamp)
- **Fonts:** Inter, Bricolage Grotesque and JetBrains Mono (SIL Open Font License 1.1), self-hosted in `frontend/public/fonts/`, extracted from the team's own design prototype.
- **Visual design:** `frontend/src/styles/prototype.css`, the logo, and the orb shader come from the team's MetaMate prototype (`designs/`). Only styles and visuals were reused; its simulated logic and mock data were not.
- **AI-assisted code:** the UI revamp (staff auth, role-scoped routes, meeting UI, admin, support and analytics screens) was written with Claude Code (Anthropic) and reviewed and tested by the team. No OpenAI API is called.
