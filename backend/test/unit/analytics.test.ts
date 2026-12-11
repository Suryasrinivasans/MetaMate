import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANALYTICS_FALLBACK_SUMMARY, fallbackReport } from '../../src/services/analyticsService.js';

test('analytics fallback: only recorded facts, clearly labelled', () => {
  const report = fallbackReport([
    { status: 'UNAVAILABLE', question: 'Can we get 30% off for 200 seats?' },
    { status: 'RESOLVED', question: 'Do you support SSO?' },
  ]);
  assert.equal(report.summary, ANALYTICS_FALLBACK_SUMMARY);
  assert.deepEqual(report.unansweredQuestions, ['Can we get 30% off for 200 seats?']);
  assert.deepEqual(report.questionsAsked, []);
  assert.deepEqual(report.featuresDemonstrated, []);
  assert.equal(report.outcome, null);
});

test('analytics fallback: no escalations gives an empty, labelled report', () => {
  const report = fallbackReport([]);
  assert.deepEqual(report.unansweredQuestions, []);
  assert.match(report.summary, /unavailable/i);
});
