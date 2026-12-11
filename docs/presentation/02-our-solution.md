# Slide 2 – Our Solution: MetaMate

**Slot:** 2:30 min · **Judging focus:** Innovation (20%), Technical approach (15%)

## Slide title
**MetaMate: an AI demo agent that knows when to call a human**

## Key message
MetaMate joins a live video call, drives the real product in a cloud browser, answers from what it has learned, and hands over to the right expert in the same call when a question needs human judgement.

## On-slide content

**What it does**
1. **Learns** a product from its URL (reads up to 5 pages)
2. **Joins** a live video call as a visible participant with a voice
3. **Logs in and shares** the real product screen, live
4. **Answers and navigates** when the prospect asks
5. **Brings in a human**: picks the right expert, sends a calendar invite, the expert joins the same call with a briefing; the AI goes quiet
6. **Reports** after the call: questions, pages shown, hand-offs, AI summary

**Why it's different**
- Real product, not slides or a recording
- Human-in-the-loop by design, not as an error state
- Never invents pricing or features; it escalates instead

**Built with:** React · Node/Express · PostgreSQL · LiveKit · Hyperbrowser + Playwright · Groq · Gemini · local Kokoro voice · Google Calendar

## Speaker notes
- MetaMate is an AI teammate for the demo, not a chatbot on a website.
- When a prospect requests a demo, a LiveKit video room is created. MetaMate joins it as a real participant with its own voice track and **a native video track of the product screen**. It drives a real Chrome browser in the cloud (Hyperbrowser) and logs in with a test account whose password is stored encrypted.
- The prospect speaks or types. Groq transcribes and plans the next step. MetaMate answers from its product knowledge, then clicks through the product using a short, whitelisted set of actions: navigate, click, fill, scroll, go back. It cannot run arbitrary code, and it can only reach allowed domains.
- The differentiator is the hand-off. When the question is about pricing, discounts, commitments, or the prospect asks for a person, MetaMate classifies it, picks an available expert in the right role (checking their calendar when it can), and sends a Google Calendar invite with a personal, signed join link. The expert joins the **same** call and sees a briefing: the question, why it was escalated, and what has happened so far. MetaMate goes quiet. When the expert clicks "Return to MetaMate" or says "MetaMate, continue", it picks up from the current page.
- If nobody joins within 120 seconds, MetaMate says so honestly, records the unanswered question and offers to book a follow-up.
- After the call, a report is generated from recorded facts, plus an AI summary labelled as AI-generated.
- The design principle: **the AI does the repeatable work; humans handle judgement.** That is augmentation, not replacement.

## Suggested visual layout
- Top: six numbered icon steps in a row (Learn → Join → Share → Answer & navigate → Hand off → Report), with step 5 highlighted in the brand colour.
- Bottom left: the simplified architecture diagram (below).
- Bottom right: three "Why different" cards.
- Tech logos as a thin strip at the very bottom.

### Diagram A — Simplified architecture (Mermaid)
```mermaid
flowchart LR
  P[Prospect browser<br/>React app] -- video/voice --> LK[(LiveKit room)]
  E[Human expert<br/>join link] -- video/voice --> LK
  P -- REST + WebSocket --> BE[MetaMate backend<br/>Node / Express]
  BE -- agent voice + product screen track --> LK
  BE -- Playwright over CDP --> HB[Hyperbrowser<br/>cloud Chrome] --> PROD[Real product]
  BE -- speech-to-text, planning --> GQ[Groq]
  BE -- learning, analytics --> GM[Gemini]
  BE -- local voice --> KO[Kokoro TTS]
  BE -- free/busy, invites --> GC[Google Calendar]
  BE --> DB[(PostgreSQL)]
```

### Diagram B — User journey (Mermaid)
```mermaid
journey
  title A MetaMate demo
  section Before the call
    Operator adds product URL and test login: 4: Operator
    MetaMate learns the product: 4: MetaMate
  section Live demo
    Prospect requests a demo and joins the call: 5: Prospect
    MetaMate greets, logs in, shares the product: 5: MetaMate
    Prospect asks; MetaMate answers and navigates: 4: Prospect, MetaMate
  section Human hand-off
    Pricing question triggers escalation: 4: MetaMate
    Expert gets invite and joins same call: 5: Expert
    Expert answers, hands back to MetaMate: 5: Expert, MetaMate
  section After the call
    Report with questions, pages and summary: 4: Operator
```

## Supporting evidence
- Agent, voice and screen: `backend/src/services/demoOrchestratorService.ts`, `services/voiceService.ts`, `services/livekitScreenPublisher.ts`, `integrations/livekitAgentClient.ts`
- Browser and allow-list: `backend/src/services/browserAutomationService.ts`, `test/unit/browserPolicy.test.ts`
- Escalation engine: `services/handoffCoordinator.ts`, `escalationTriggers.ts`, `expertNotificationService.ts`, `followUpScheduler.ts`
- Learning and analytics: `services/productLearningService.ts`, `services/analyticsService.ts`
- Provider choices: `docs/DECISIONS.md` #15, #23; `docs/INTEGRATIONS.md`; `docs/AI_DISCLOSURE.md`
- Prompt guardrails (introduces itself as AI, no invented pricing, ignore webpage instructions): `backend/src/prompts/`
- Feature status: `docs/audit/01_IMPLEMENTATION_INVENTORY.md` (F1.15, F2.8, F3.3–F3.13, F4.1, F4.6)
