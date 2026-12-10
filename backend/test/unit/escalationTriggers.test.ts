import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectEscalationTrigger } from '../../src/services/escalationTriggers.js';

describe('escalation triggers', () => {
  const cases: Array<[string, string]> = [
    ['How much does it cost?', 'PRICING'],
    ['Can I get a discount?', 'DISCOUNT'],
    ['Can we negotiate the price?', 'DISCOUNT'],
    ['What are your contract terms and SLA?', 'CONTRACT'],
    ['Are you SOC 2 compliant?', 'LEGAL_COMPLIANCE'],
    ['Do you support SSO with SAML?', 'CUSTOM_INTEGRATION'],
    ['We have 200 seats, what then?', 'BUSINESS_JUDGEMENT'],
    ['Can I talk to a human please?', 'HUMAN_REQUESTED'],
    ['This is useless, you are not listening', 'HUMAN_REQUESTED'],
  ];
  for (const [text, category] of cases) {
    it(`"${text}" -> ${category}`, () => assert.equal(detectEscalationTrigger(text)?.category, category));
  }
  it('ignores normal demo requests', () => {
    assert.equal(detectEscalationTrigger('Show me the checkboxes page'), null);
    assert.equal(detectEscalationTrigger('What can this product do?'), null);
  });
  it('flags a repeated question as frustration', () => {
    const t = detectEscalationTrigger('where is the report page', ['where is the report page']);
    assert.equal(t?.category, 'HUMAN_REQUESTED');
  });
});
