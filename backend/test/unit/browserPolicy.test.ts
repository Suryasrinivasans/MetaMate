import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildAllowedHosts,
  checkActionAllowed,
  isAllowedUrl,
  type InteractiveElement,
} from '../../src/services/browserAutomationService.js';

const policy = { allowSubmit: false, allowFill: false, allowedHosts: ['example.com'] };
const el = (kind: InteractiveElement['kind']): InteractiveElement => ({ index: 1, tag: 'x', kind, text: 't' });

describe('browser action allow-list', () => {
  it('limits navigation to allowed hosts and subdomains', () => {
    assert.equal(isAllowedUrl('https://example.com/a', ['example.com']), true);
    assert.equal(isAllowedUrl('https://app.example.com/a', ['example.com']), true);
    assert.equal(isAllowedUrl('https://evil-example.com/', ['example.com']), false);
    assert.equal(isAllowedUrl('javascript:alert(1)', ['example.com']), false);
    assert.equal(isAllowedUrl('file:///etc/passwd', ['example.com']), false);
  });
  it('builds allowed hosts from product url and extra domains', () => {
    assert.deepEqual(buildAllowedHosts('https://app.example.com/x', ['https://cdn.example.com/y']), ['app.example.com', 'cdn.example.com']);
  });
  it('allows clicking links and nav, blocks submit and other controls by default', () => {
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, el('link'), policy).allowed, true);
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, el('nav'), policy).allowed, true);
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, el('submit'), policy).allowed, false);
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, el('other'), policy).allowed, false);
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, undefined, policy).allowed, false);
  });
  it('submit needs explicit allowance', () => {
    assert.equal(checkActionAllowed({ type: 'click', index: 1 }, el('submit'), { ...policy, allowSubmit: true }).allowed, true);
  });
  it('fill is refused unless enabled and only on inputs', () => {
    assert.equal(checkActionAllowed({ type: 'fill', index: 1, text: 'x' }, el('input'), policy).allowed, false);
    assert.equal(checkActionAllowed({ type: 'fill', index: 1, text: 'x' }, el('input'), { ...policy, allowFill: true }).allowed, true);
    assert.equal(checkActionAllowed({ type: 'fill', index: 1, text: 'x' }, el('link'), { ...policy, allowFill: true }).allowed, false);
  });
  it('navigate action honours the host list', () => {
    assert.equal(checkActionAllowed({ type: 'navigate', url: 'https://other.com' }, undefined, policy).allowed, false);
    assert.equal(checkActionAllowed({ type: 'navigate', url: 'https://example.com/x' }, undefined, policy).allowed, true);
  });
});
