import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TEAM_MEMBER_ROLES } from '@metamate/shared';
import { applyGuards, type ConversationDecision } from '../../src/services/conversationService.js';
import {
  claimsExpertPresence,
  claimsHumanIdentity,
  IDENTITY_CLARIFICATION,
  invitingLine,
  isSafeAgentLine,
  mentionsPricingCommitment,
} from '../../src/services/handoffMessages.js';

describe('handoff lines: AI identity and honesty', () => {
  it('the inviting line says MetaMate is an AI and that the expert is only invited', () => {
    for (const role of TEAM_MEMBER_ROLES) {
      const line = invitingLine({ name: 'Priya', role });
      assert.match(line, /\bAI assistant\b/);
      assert.match(line, /inviting Priya/);
      assert.equal(isSafeAgentLine(line), true, line);
      assert.doesNotMatch(line, /notified|on (her|his|their) way|will join shortly/i);
    }
  });

  it('detects the AI claiming to be human or part of the team', () => {
    for (const text of ["I'm a real person, don't worry.", 'I am human.', "I'm not a bot.", "I'm from the sales team."]) {
      assert.equal(claimsHumanIdentity(text), true, text);
    }
    for (const text of ["I'm MetaMate, an AI assistant.", "I'm happy to show you the reports page.", 'A person can approve each request.']) {
      assert.equal(claimsHumanIdentity(text), false, text);
    }
  });

  it('detects unverified claims that an expert is present', () => {
    for (const text of ['Priya has joined.', 'Priya just joined us.', 'Priya is on the call now.']) {
      assert.equal(claimsExpertPresence(text), true, text);
    }
    assert.equal(claimsExpertPresence("I'm inviting Priya to join this call."), false);
  });

  it('detects prices, discounts and commitments', () => {
    for (const text of ['It is $49 per seat.', 'That costs 30 dollars.', 'You can get 20% off.', 'The price is 1,200 a year.', 'We can offer you a better deal.', '₹500 monthly']) {
      assert.equal(mentionsPricingCommitment(text), true, text);
    }
    for (const text of ['The dashboard shows 95% of tickets resolved.', 'Click the Pricing tab to see plans.', 'You can export 3 reports.']) {
      assert.equal(mentionsPricingCommitment(text), false, text);
    }
  });
});

describe('conversation guards: identity and pricing', () => {
  const base: ConversationDecision = { confidence: 0.9, intent: 'ANSWER', reply: 'ok', browserGoal: null, escalation: null };

  it('a reply that states a price is escalated to a human instead of being said', () => {
    const d = applyGuards({ ...base, reply: 'The Pro plan is $29 per user per month.' });
    assert.equal(d.intent, 'ESCALATE');
    assert.equal(d.escalation?.category, 'PRICING');
    assert.equal(d.reply, '');
  });

  it('a SHOW reply offering a discount is escalated and does not navigate', () => {
    const d = applyGuards({ ...base, intent: 'SHOW', browserGoal: 'open billing', reply: 'I can give you a discount, let me show billing.' });
    assert.equal(d.intent, 'ESCALATE');
    assert.equal(d.browserGoal, null);
  });

  it('a reply claiming to be human is replaced with an AI disclosure', () => {
    const d = applyGuards({ ...base, reply: "Yes, I'm a real person on the sales team." });
    assert.equal(d.intent, 'ANSWER');
    assert.equal(d.reply, IDENTITY_CLARIFICATION);
  });

  it('ordinary grounded answers pass unchanged', () => {
    const d = applyGuards({ ...base, reply: 'Once you have joined a workspace, the dashboard shows 95% of tickets.' });
    assert.deepEqual(d, { ...base, reply: 'Once you have joined a workspace, the dashboard shows 95% of tickets.' });
  });
});
