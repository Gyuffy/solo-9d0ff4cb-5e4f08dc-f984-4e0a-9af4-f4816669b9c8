'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../lib/solver');
const { createSession, applyFixed, resolve } = require('../lib/session');

const p = (key, rows) => ({ key, cells: rows.replace(/[^BWU]/g, '').split('') });

function basePapers() {
  return [
    p('a', 'BBB BBB BBB'),
    p('b', 'WBB BBB BBB'),
    p('c', 'WWB BBB BBB'),
  ];
}

test('a successful evidence fix is committed and narrows placement', () => {
  const session = createSession(basePapers());
  const first = resolve(session);
  assert.strictEqual(first.accepted, true);
  assert.strictEqual(session.result.slotOptions[1].options.length, 4);

  const fixed = [{ key: 'b', slot: 2, orientation: 0 }];
  const out = applyFixed(session, fixed);
  assert.strictEqual(out.accepted, true);
  assert.deepStrictEqual(out.committedFixed, fixed);
  assert.strictEqual(session.result.slotOptions[1].options.length, 1);
  assert.strictEqual(session.result.slotOptions[1].determined, true);
});

test('conflicting evidence is rejected and the prior result is preserved', () => {
  const session = createSession(basePapers());
  resolve(session);
  const before = session.result;
  const beforeCount = before.solutionCount;

  const out = applyFixed(session, [
    { key: 'b', slot: 2, orientation: 180 },
    { key: 'c', slot: 3, orientation: 0 },
  ]);
  assert.strictEqual(out.accepted, false);
  assert.match(out.message, /矛盾/);
  assert.strictEqual(out.result, before);
  assert.strictEqual(session.result.solutionCount, beforeCount);
  assert.deepStrictEqual(out.committedFixed, []);
});

test('rejected evidence does not overwrite an earlier accepted fix', () => {
  const session = createSession(basePapers());
  applyFixed(session, [{ key: 'b', slot: 2, orientation: 0 }]);
  const accepted = session.committedFixed.map((f) => ({ ...f }));

  const out = applyFixed(session, [
    { key: 'b', slot: 2, orientation: 0 },
    { key: 'c', slot: 2, orientation: 0 },
  ]);
  assert.strictEqual(out.accepted, false);
  assert.deepStrictEqual(session.committedFixed, accepted);
  assert.strictEqual(session.result.slotOptions[1].options.length, 1);
});

test('evidence re-added on identical data is idempotent', () => {
  const session = createSession(basePapers());
  applyFixed(session, [{ key: 'c', slot: 3, orientation: 0 }]);
  const count = session.result.solutionCount;
  const out = applyFixed(session, [{ key: 'c', slot: 3, orientation: 0 }]);
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.result.solutionCount, count);
});

test('removing evidence restores the narrower-from-scratch option set', () => {
  const session = createSession(basePapers());
  resolve(session);
  const wide = session.result.slotOptions[1].options.length;
  applyFixed(session, [{ key: 'b', slot: 2, orientation: 0 }]);
  assert.strictEqual(session.result.slotOptions[1].options.length, 1);
  const out = applyFixed(session, []);
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.result.slotOptions[1].options.length, wide);
  assert.strictEqual(out.result.slotOptions[1].label, null);
});

test('invalid evidence (unknown paper) is rejected, not thrown', () => {
  const session = createSession(basePapers());
  resolve(session);
  const out = applyFixed(session, [{ key: 'zzz', slot: 2, orientation: 0 }]);
  assert.strictEqual(out.accepted, false);
  assert.match(out.message, /不存在/);
  assert.strictEqual(session.result.solutionCount, 4);
});

test('session solve matches direct solver output', () => {
  const papers = basePapers();
  const session = createSession(papers);
  const viaSession = resolve(session);
  const direct = S.solve({ papers });
  assert.deepStrictEqual(viaSession.result.slotOptions, direct.slotOptions);
});
