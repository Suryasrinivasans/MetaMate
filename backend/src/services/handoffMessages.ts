import type { TeamMemberRole } from '@metamate/shared';

/**
 * Deterministic lines the agent says around a human handoff, plus pure checks for lines that would
 * misrepresent who is speaking, who is present, or what was promised. Templates are used wherever a
 * claim has to be true (an invitation was created; nobody has joined yet), so no LLM can overstate it.
 */

export function roleLabel(role: TeamMemberRole): string {
  return role.replace(/_/g, ' ').toLowerCase();
}

/** Said once a real invitation exists. Never claims the expert has joined or been reached. */
export function invitingLine(member: { name: string; role: TeamMemberRole }): string {
  return `As an AI assistant I shouldn't answer that one myself, so I'm inviting ${member.name} from our ${roleLabel(member.role)} team to join this call. It can take a minute or two, and the product stays on screen meanwhile.`;
}

export const NO_ONE_AVAILABLE_LINE = "Nobody from the team is available right now, so I'll make sure someone follows up with you.";

const ASK_FOR_TIME = 'Shall we schedule a call with them instead? Just tell me a day and time that suits you.';

/** Nobody could be invited (no owner free, or the invitation failed). No answer is attempted. */
export function unavailableOfferLine(role: TeamMemberRole): string {
  return `Nobody from our ${roleLabel(role)} team is available right now, and as an AI assistant I shouldn't guess at that one. ${ASK_FOR_TIME}`;
}

/** The invited expert did not join in time. Says so plainly and offers a call; never answers the question. */
export function joinTimeoutLine(name: string): string {
  return `I'm sorry, ${name} couldn't join just now, and our experts aren't available at the moment. Your question is noted, so it won't get lost. ${ASK_FOR_TIME}`;
}

/** Only after the LiveKit room reported this person present. */
export function expertAlreadyHereLine(member: { name: string; role: TeamMemberRole }): string {
  return `${member.name} from our ${roleLabel(member.role)} team is already on the call, so I'll hand over to them.`;
}

/** Only after the LiveKit room reported the late join. */
export function lateJoinLine(name: string): string {
  return `${name} has just joined the call, so I'll hand over to them.`;
}

/** Only after the expert left the room and did not come back within the grace period. */
export function expertLeftLine(name: string): string {
  return `It looks like ${name} has stepped out of the call.`;
}

export function whoLabel(offer: { teamMemberName: string | null; role: TeamMemberRole }): string {
  return offer.teamMemberName ?? `our ${roleLabel(offer.role)} team`;
}

export const RESCHEDULE_LINES = {
  booked: (who: string, when: string) => `Done. I've booked a call with ${who} for ${when}, and a calendar invite is on its way to your email.`,
  busy: (who: string, options: string[]) =>
    options.length > 0
      ? `${who} isn't free then. I could do ${options.join(' or ')}, or you can name another time.`
      : `${who} isn't free then. Could you suggest another day and time?`,
  askAgain: "Sorry, I didn't catch a day and time I can book. Could you say it like \"Thursday at 3 pm\"?",
  declined: "No problem, your question is noted for the team. Let's carry on with the demo.",
  calendarDown: "I couldn't reach the calendar just now, but your question is noted and the team will follow up with you.",
  giveUp: "Let's leave it there for now. Your question is noted and the team will reach out to find a time.",
} as const;

export const IDENTITY_CLARIFICATION = "Just to be clear, I'm MetaMate, an AI assistant, not a person.";

const HUMAN_IDENTITY = [
  /\b(?:i am|i'm|im)\s+(?:an?\s+)?(?:real\s+)?(?:human(?:\s+being)?|person)\b/i,
  /\b(?:i am|i'm|im)\s+not\s+(?:an?\s+)?(?:ai|a\.i\.|bot|robot|machine|virtual assistant|computer)\b/i,
  /\b(?:i am|i'm|im)\s+(?:from|on|part of|with)\s+(?:the|our)\s+(?:sales|support|product|account|accounts|operations|ops|legal)\b/i,
];

const EXPERT_PRESENCE = [
  /\b(?:has|have)\s+(?:now\s+|just\s+)?joined\b/i,
  /\bjust\s+joined\b/i,
  /\b(?:is|are)\s+(?:now\s+)?(?:on the call|on the line|in the call|in the room|with us now)\b/i,
];

const PRICING_COMMITMENT = [
  /(?:[$€£₹]|\b(?:usd|eur|gbp|inr|rs\.?)\s?)\s?\d/i,
  /\b\d[\d,.]*\s?(?:dollars|euros|pounds|rupees|bucks)\b/i,
  /\b\d+(?:\.\d+)?\s?%\s*(?:off|discount)\b/i,
  /\b(?:discount|price|pricing|cost|costs|fee)\s+(?:is|of|would be|will be|starts at)\s+\S*\d/i,
  /\b(?:we|i)\s+(?:can|will|could)\s+(?:offer you|give you a (?:discount|deal|better price)|guarantee)\b/i,
];

/** The line claims the speaker (the AI) is a human, or speaks as a member of the team. */
export function claimsHumanIdentity(text: string): boolean {
  return HUMAN_IDENTITY.some((pattern) => pattern.test(text));
}

/** The line claims a human is already present, which only the LiveKit join event may establish. */
export function claimsExpertPresence(text: string): boolean {
  return EXPERT_PRESENCE.some((pattern) => pattern.test(text));
}

/** The line states a price, discount or commercial commitment, which only a human may give. */
export function mentionsPricingCommitment(text: string): boolean {
  return PRICING_COMMITMENT.some((pattern) => pattern.test(text));
}

/** Safe for the agent to say without verification: no human identity, presence or pricing claim. */
export function isSafeAgentLine(text: string): boolean {
  return !claimsHumanIdentity(text) && !claimsExpertPresence(text) && !mentionsPricingCommitment(text);
}

// ---------- Handback ----------

const CONTINUE_CUE = /\bmeta\s?mate\b[\s,.:;-]*(please\s+)?(continue|resume|carry on|go ahead)\b/i;

/**
 * Whole utterances that carry nothing to answer. Speech-to-text also produces exactly these from noise
 * or silence ("Thank you." is a well-known Whisper hallucination), so they must not interrupt the tour
 * or trigger a reply. Yes/no/okay are deliberately NOT here: they can answer a question.
 */
const FILLER_UTTERANCE = /^(?:thank you(?: very much| so much)?|thanks(?: a lot)?|you|so|bye|uh+|um+|hmm+|mm+|ah+|oh)[\s.,!?…]*$/i;

export function isFillerUtterance(text: string): boolean {
  const t = text.trim();
  // Punctuation-only transcripts ("...", ". . .") are Whisper noise, never speech.
  return !/[\p{L}\p{N}]/u.test(t) || FILLER_UTTERANCE.test(t);
}

/** "MetaMate, continue" (and close variants): the spoken handback cue. */
export function isContinueCue(text: string): boolean {
  return CONTINUE_CUE.test(text);
}

/** Removes the cue so it is not mistaken for content in the recap. */
export function stripContinueCue(text: string): string {
  return text.replace(new RegExp(CONTINUE_CUE.source, 'gi'), '').replace(/\s+/g, ' ').trim();
}

export function thanksLine(expertName: string | null): string {
  return expertName ? `Thanks, ${expertName}.` : 'Thanks.';
}

/**
 * A recap is spoken only if it adds nothing the transcript does not support: short, no identity, presence
 * or pricing claims, and every number in it appears in the source lines.
 */
export function isGroundedRecap(recap: string, source: string): boolean {
  const text = recap.trim();
  if (!text || text.length > 300) return false;
  if (!isSafeAgentLine(text)) return false;
  const sourceNumbers = new Set(source.match(/\d+(?:[.,]\d+)?/g) ?? []);
  return (text.match(/\d+(?:[.,]\d+)?/g) ?? []).every((n) => sourceNumbers.has(n));
}

/** Page titles are untrusted page content: cleaned and bounded before being spoken. */
function cleanTitle(title: string | null): string | null {
  const cleaned = (title ?? '').replace(/[\u0000-\u001f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || null;
}

/** Recap + where the demo resumes. The product is not navigated: the walkthrough continues from this screen. */
export function composeResumeLine(recap: string, pageTitle: string | null): string {
  const title = cleanTitle(pageTitle);
  return title ? `${recap} We're still on the ${title} page, so let's pick up from there.` : `${recap} Let's carry on with the demo.`;
}
