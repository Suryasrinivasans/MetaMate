import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyGuards, type ConversationDecision } from '../../src/services/conversationService.js';
import { ROLE_FOR_CATEGORY } from '../../src/services/escalationService.js';
import { ESCALATION_CATEGORIES } from '@metamate/shared';

const base: ConversationDecision = { confidence: 0.9, intent: 'ANSWER', reply: 'ok', browserGoal: null, escalation: null };

describe('conversation guards (grounded answers)', () => {
  it('keeps confident answers', () => assert.equal(applyGuards(base).intent, 'ANSWER'));
  it('escalates instead of guessing when confidence is low', () => {
    const d = applyGuards({ ...base, confidence: 0.2 });
    assert.equal(d.intent, 'ESCALATE');
    assert.equal(d.escalation?.category, 'UNKNOWN_ANSWER');
  });
  it('low-confidence SHOW also escalates', () => assert.equal(applyGuards({ ...base, intent: 'SHOW', confidence: 0.1 }).intent, 'ESCALATE'));
  it('ESCALATE without details gets a default category', () => assert.equal(applyGuards({ ...base, intent: 'ESCALATE' }).escalation?.category, 'UNKNOWN_ANSWER'));
  it('every escalation category maps to a role', () => {
    for (const c of ESCALATION_CATEGORIES) assert.ok(ROLE_FOR_CATEGORY[c], c);
  });
});
