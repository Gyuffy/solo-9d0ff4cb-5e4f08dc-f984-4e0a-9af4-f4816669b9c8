'use strict';
const test = require('node:test');
const assert = require('node:assert');

/**
 * 端到端测试：启动服务器，走 HTTP 接口，并模拟前端的“保留原定位”决策。
 */
const { server } = require('../server');

let base;

test.before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

test.after(() => {
  server.close();
});

async function post(payload) {
  const res = await fetch(base + '/api/solve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json() };
}

async function get(pathname) {
  const res = await fetch(base + pathname);
  return { status: res.status, type: res.headers.get('content-type'), text: await res.text() };
}

const B = 'B', W = 'W';
const p = (key, rows) => ({ key, cells: rows.replace(/[^BWU]/g, '').split('') });

test('serves the page and assets', async () => {
  const index = await get('/');
  assert.strictEqual(index.status, 200);
  assert.match(index.type, /text\/html/);
  assert.match(index.text, /九宫格/);
  const solver = await get('/solver.js');
  assert.strictEqual(solver.status, 200);
  assert.match(solver.text, /globalThis/);
  const app = await get('/app.js');
  assert.strictEqual(app.status, 200);
});

test('POST /api/solve happy path', async () => {
  const r = await post({
    papers: [p('a', 'UBB BBB BWB'), p('b', 'WBB BBB BWB')],
  });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.slotOptions.length, 2);
  assert.strictEqual(r.body.slotOptions[1].determined, true);
  assert.deepStrictEqual(r.body.slotOptions[1].label.marked.map(Boolean), [
    true, false, false, false, false, false, false, false, false,
  ]);
});

test('POST /api/solve reports conflict and keeps prior placement', async () => {
  const papers = [
    p('a', 'BBB BBB BBB'),
    p('b', 'WBB BBB BBB'),
    p('c', 'WWB BBB BBB'),
  ];
  const good = await post({ papers });
  assert.strictEqual(good.body.ok, true);

  const bad = await post({
    papers,
    fixed: [
      { key: 'b', slot: 2, orientation: 180 },
      { key: 'c', slot: 3, orientation: 0 },
    ],
  });
  assert.strictEqual(bad.status, 200);
  assert.strictEqual(bad.body.ok, false);
  assert.strictEqual(bad.body.kind, 'conflict');
  assert.match(bad.body.message, /矛盾/);

  // 前端的保留策略：不采纳矛盾输入，重新按原依据求解。
  const kept = await post({ papers, fixed: [] });
  assert.strictEqual(kept.body.ok, true);
  assert.strictEqual(kept.body.solutionCount, good.body.solutionCount);
});

test('invalid payloads return 400', async () => {
  const badJson = await fetch(base + '/api/solve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.strictEqual(badJson.status, 400);

  const tooFew = await post({ papers: [p('a', 'BBB BBB BBB')] });
  assert.strictEqual(tooFew.status, 400);
  assert.match(tooFew.body.error, /2 到 5/);

  const badCell = await post({
    papers: [p('a', 'BBB BBB BBB'), { key: 'b', cells: ['X', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B'] }],
  });
  assert.strictEqual(badCell.status, 400);
});

test('unknown route is 404 and wrong method is 405', async () => {
  const missing = await get('/nope');
  assert.strictEqual(missing.status, 404);
  const del = await fetch(base + '/api/solve', { method: 'DELETE' });
  assert.strictEqual(del.status, 405);
});

test('two-to-five sheet range accepted at boundaries', async () => {
  const two = await post({ papers: [p('a', 'BBB BBB BBB'), p('b', 'WBB BBB BBB')] });
  assert.strictEqual(two.body.ok, true);
  const five = await post({
    papers: [
      p('a', 'BBB BBB BBB'),
      p('b', 'WBB BBB BBB'),
      p('c', 'WWB BBB BBB'),
      p('d', 'WWW BBB BBB'),
      p('e', 'WWW WBB BBB'),
    ],
  });
  assert.strictEqual(five.body.ok, true);
  assert.strictEqual(five.body.slotOptions.length, 5);
});
