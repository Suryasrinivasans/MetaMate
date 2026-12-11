# MetaMate — Jury Presentation (Master)

**Event:** MetaThon 1.0 · **Format:** 6 slides incl. live demo · **Target:** 17:30 min (+ buffer to 20:00) · **Narrative:** Problem → Solution → Execution → Impact → Proof → Engineering learnings

> Order note: the brief numbers the live demo as Slide 5, after Outcomes. We keep that order: Slide 4 makes the claims, Slide 5 proves them live. Option: present the demo straight after Slide 2 if the jury prefers to see it early. `[TEAM CONFIRMATION REQUIRED]`

## Timing plan
| # | Slide | Time | Cumulative | Criterion served |
|---|---|---|---|---|
| 1 | Project Overview | 2:00 | 2:00 | Problem & business value |
| 2 | Our Solution | 2:30 | 4:30 | Innovation, technical approach |
| 3 | Development Timeline | 1:30 | 6:00 | Feasibility |
| 4 | Outcomes, Impact & Future | 2:00 | 8:00 | Business value |
| 5 | **Live demo** | **8:00** | 16:00 | **Functionality (30%)**, UX |
| 6 | Bottlenecks & Challenges | 1:30 | 17:30 | Technical approach |
| — | Close + buffer | 0:30–2:30 | ≤20:00 | — |

---

## Slide 1 — MetaMate: Your demo's best teammate (2:00)
**Key message:** Prospects want to see the product when they are interested; live demos depend on a few busy people.

**On slide:** Problem bullets · three persona cards (Prospect / Sales / Product) · goal statement.

**Say:** Open with the relatable "form, then wait three days" story. Demos are where deals move, and also a bottleneck. Chatbots and videos can't show the real product or answer commercial questions. Our goal: an instant live demo by an AI that brings in the right human when needed.

**Transition →** "So what does that look like in practice?"

Details: [01-project-overview.md](01-project-overview.md)

## Slide 2 — An AI demo agent that knows when to call a human (2:30)
**Key message:** MetaMate joins the call, drives the real product, answers from learned knowledge, and hands over to the right expert in the same call.

**On slide:** 6-step strip (Learn, Join, Share, Answer & navigate, **Hand off**, Report) · architecture diagram · "why different" cards · tech strip.

**Say:** Walk the architecture once, left to right. Spend most of the time on the hand-off: role routing, calendar invite, signed link, briefing, AI goes quiet, hand-back. End on "augments humans, doesn't replace them."

**Transition →** "We built this in 24 hours. Here's how."

Details: [02-our-solution.md](02-our-solution.md)

## Slide 3 — Six phases (1:30)
**Key message:** Parallel build with a joint test at every checkpoint, so each step built on a working one.

**On slide:** Horizontal timeline 0–5 (0–4 ✅, 5 🟡) with commit times.

**Say:** Kickoff contracts → parallel build → merge → checkpoint test. Logged-in product in a call by ~3 a.m.; talking agent by ~5:30; escalation by ~10:30; learning and analytics by ~11:00; Phase 5 is hardening and rehearsal.

**Transition →** "Here's what that produced."

Details: [03-development-timeline.md](03-development-timeline.md)

## Slide 4 — Outcomes, impact, future (2:00)
**Key message:** The full journey works on a real product; business benefits follow from it; we're clear about what production needs.

**On slide:** **19/19** journey steps · **162/162** tests · both trophy goals · expected-impact list (labelled "expected") · prioritised roadmap.

**Say:** Separate what we measured from what we expect. No invented percentages. Say plainly that turns take seconds, not real-time.

**Transition →** "Rather than tell you, let us show you."

Details: [04-outcomes-impact-future-scope.md](04-outcomes-impact-future-scope.md)

## Slide 5 — Live demo (8:00)
**Key message:** Learn, call, navigate, escalate, hand back, report: live, on a real product.

**Run:** 1 Learned product page (1:00) → 2 Start call (0:45) → 3 Logged-in screen share (0:45) → 4 Navigate: cart, sort by name (1:00) → 5 Contextual question (0:45) → 6 "Volume pricing for 200 seats?" (0:30) → 7 Expert joins, answers, hands back, MetaMate resumes (1:30) → 8 End, report, overview (1:00) → 0:45 slack.

**Rules:** Don't run learning live. Don't say "price" before Step 6. Narrate the waits. On failure: say it plainly, use the fallback, keep going.

**Transition →** "Getting here wasn't smooth. Here's what we learned."

Details and checklist: [05-live-application-demo.md](05-live-application-demo.md)

## Slide 6 — What was hard, and what we learned (1:30)
**Key message:** Real-time media, AI acting in a real product, and parallel integration were the hard parts; most are solved, the rest are named.

**On slide:** 6 cards: Challenge / Resolution / Learning, each with a status chip.

**Say:** Pick three to speak to: the screen-share pipeline, the escalation merge, and AI intent accuracy. Mention the security audit as evidence of discipline.

**Close (0:30):** "MetaMate gives every prospect an instant, live demo of the real product, and gives your experts only the conversations that need them. It's a prototype today, a working one, and we know exactly what it takes to make it production-ready. Thank you."

Details: [06-bottlenecks-challenges.md](06-bottlenecks-challenges.md)

---

## Supporting documents
- [JURY_QA.md](JURY_QA.md): likely questions with evidence-based answers
- [EVIDENCE_AND_DISCLOSURES.md](EVIDENCE_AND_DISCLOSURES.md): implemented vs partial vs planned, test results, dependencies, limitations, items to confirm
