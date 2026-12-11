import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANALYTICS_FALLBACK_SUMMARY, NO_CONVERSATION_SUMMARY, composeReport, type RecordedData } from '../../src/services/analyticsService.js';

const data: RecordedData = {
  prospectLines: ['Can you show me checkboxes?', 'Can we get 30% off for 200 seats?', 'Can you show me checkboxes?'],
  pageTitles: ['Checkboxes', 'Dropdown', 'Checkboxes'],
  escalations: [
    { status: 'UNAVAILABLE', question: 'Can we get 30% off for 200 seats?' },
    { status: 'RESOLVED', question: 'Do you support SSO?' },
  ],
};

test('analytics without AI: recorded facts only, clearly labelled', () => {
  const report = composeReport(data, null);
  assert.equal(report.summary, ANALYTICS_FALLBACK_SUMMARY);
  assert.deepEqual(report.questionsAsked, ['Can you show me checkboxes?', 'Can we get 30% off for 200 seats?']);
  assert.deepEqual(report.featuresDemonstrated, ['Checkboxes', 'Dropdown']);
  assert.deepEqual(report.unansweredQuestions, ['Can we get 30% off for 200 seats?']);
  assert.deepEqual(report.productFeedback, []);
  assert.equal(report.outcome, null);
});

test('analytics for a session where the prospect never spoke: no invented content', () => {
  const report = composeReport({ prospectLines: [], pageTitles: [], escalations: [] }, null);
  assert.equal(report.summary, NO_CONVERSATION_SUMMARY);
  assert.deepEqual(report.questionsAsked, []);
  assert.deepEqual(report.featuresDemonstrated, []);
  assert.deepEqual(report.unansweredQuestions, []);
});

test('analytics with AI: AI summary and lists win, recorded facts fill empty AI lists', () => {
  const report = composeReport(data, {
    questionsAsked: ['Discount for 200 seats'],
    featuresDemonstrated: [],
    unansweredQuestions: [],
    productFeedback: ['Liked the checkbox flow'],
    summary: 'Prospect explored checkboxes and asked about volume pricing.',
    outcome: 'NEEDS_FOLLOW_UP',
  });
  assert.equal(report.summary, 'Prospect explored checkboxes and asked about volume pricing.');
  assert.equal(report.outcome, 'NEEDS_FOLLOW_UP');
  assert.deepEqual(report.questionsAsked, ['Discount for 200 seats']);
  assert.deepEqual(report.featuresDemonstrated, ['Checkboxes', 'Dropdown']);
  assert.deepEqual(report.unansweredQuestions, ['Can we get 30% off for 200 seats?']);
  assert.deepEqual(report.productFeedback, ['Liked the checkbox flow']);
});

test('recorded lists are capped and skip blank lines', () => {
  const many = Array.from({ length: 30 }, (_, i) => `question ${i}`);
  const report = composeReport({ prospectLines: [...many, '  '], pageTitles: [], escalations: [] }, null);
  assert.equal(report.questionsAsked.length, 20);
  assert.ok(!report.questionsAsked.includes(''));
});
