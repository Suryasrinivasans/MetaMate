import type { EscalationCategory } from '@metamate/shared';

/**
 * Deterministic escalation triggers from docs/use-cases UC-4: explicit human ask, pricing/negotiation,
 * contract/legal, deep technical/custom integration, deal-size signal, prospect frustration.
 * Low confidence is handled by conversationService.applyGuards.
 */
export interface Trigger {
  category: EscalationCategory;
  reason: string;
}

const RULES: Array<{ pattern: RegExp; category: EscalationCategory; reason: string }> = [
  { pattern: /\b(talk|speak|connect|transfer)\b.{0,20}\b(human|person|someone|rep|sales|agent|manager|teammate)\b|\b(real|actual) (person|human)\b/i, category: 'HUMAN_REQUESTED', reason: 'Prospect asked for a human' },
  { pattern: /\b(discount|coupon|negotiat\w*|better (price|deal))\b/i, category: 'DISCOUNT', reason: 'Pricing negotiation' },
  { pattern: /\b(pric(e|es|ing)|cost|quote|how much|per (seat|user|month)|subscription fee)\b/i, category: 'PRICING', reason: 'Pricing question' },
  { pattern: /\b(contract|msa|sla|renewal|terms and conditions|procurement)\b/i, category: 'CONTRACT', reason: 'Contract terms' },
  { pattern: /\b(gdpr|hipaa|soc ?2|iso ?27001|compliance|legal|dpa|data residency|penetration test)\b/i, category: 'LEGAL_COMPLIANCE', reason: 'Legal or compliance question' },
  { pattern: /\b(custom integration|integrate with our|on[- ]prem(ise)?|sso|saml|scim|api rate limit|webhook|migrat\w+ (our|from))\b/i, category: 'CUSTOM_INTEGRATION', reason: 'Deep technical or integration requirement' },
  { pattern: /\b\d{2,}\s*(seats|users|licen[cs]es|employees|people|agents)\b|\b(enterprise|company[- ]wide|rollout (to|across))\b/i, category: 'BUSINESS_JUDGEMENT', reason: 'Large deal-size signal' },
];

const FRUSTRATION = /\b(frustrat\w*|this (is )?(useless|ridiculous|not working|waste)|not helpful|you(?:'re| are) not (listening|understanding)|doesn'?t (work|help)|already (asked|told) you|that'?s not what i asked|stop repeating|annoy\w*)\b/i;

function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** `previousProspectMessages` are earlier prospect lines (oldest first); used to spot repeated questions. */
export function detectEscalationTrigger(text: string, previousProspectMessages: string[] = []): Trigger | null {
  const rule = RULES.find((r) => r.pattern.test(text));
  if (rule) return { category: rule.category, reason: rule.reason };
  if (FRUSTRATION.test(text)) return { category: 'HUMAN_REQUESTED', reason: 'Prospect appears frustrated' };
  const current = normalise(text);
  if (current.split(' ').length >= 3 && previousProspectMessages.slice(-4).some((m) => normalise(m) === current)) {
    return { category: 'HUMAN_REQUESTED', reason: 'Prospect repeated the same question' };
  }
  return null;
}
