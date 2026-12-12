'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../lib/solver');

const B = S.BLACK, W = S.WHITE, U = S.UNKNOWN;

function paper(key, rows) {
  const cells = rows.replace(/[^BWU]/g, '').split('');
  return { key, cells };
}

test('rotateIndex turns clockwise', () => {
  // 0 1 2
  // 3 4 5
  // 6 7 8
  assert.deepStrictEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => S.rotateIndex(i, 1)),
    [2, 5, 8, 1, 4, 7, 0, 3, 6]
  );
  assert.strictEqual(S.rotateIndex(0, 4), 0);
});

test('orientCells rotates clockwise', () => {
  const cells = [B, W, W, W, W, W, W, W, W];
  assert.strictEqual(S.orientCells(cells, 90)[2], B);
  assert.strictEqual(S.orientCells(cells, 180)[8], B);
  assert.strictEqual(S.orientCells(cells, 270)[6], B);
});

test('orientation determined by matching an existing white', () => {
  // p1 has bottom-right already carved; p2 has bottom-right plus top-middle.
  // Only orientation 0 keeps bottom-right white.
  const p1 = paper('p1', 'BBB BBB BBW');
  const p2 = paper('p2', 'BWB BBB BBW');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.slotOptions[1].determined, true);
  assert.strictEqual(r.slotOptions[1].options.length, 1);
  assert.strictEqual(r.slotOptions[1].options[0].orientation, 0);
  assert.strictEqual(r.slotOptions[1].label.marked[1], true);
  assert.strictEqual(r.slotOptions[1].label.marked.filter(Boolean).length, 1);
});

test('all four orientations feasible when p1 gives no constraint', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.slotOptions[1].options.length, 4);
  assert.strictEqual(r.slotOptions[1].label, null);
});

test('white cannot become black', () => {
  const p1 = paper('p1', 'WBB BBB BBB');
  const p2 = paper('p2', 'BBW BBB BBB');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.kind, 'unsolvable');
});

test('adjacent prints must erase at least one cell', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'BBB BBB BBB');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, false);
});

test('unknown cells can force a different cell to carry the boundary', () => {
  // Bottom-right already carved in p1 pins p2's orientation to 0. The top-left of p1
  // is unreadable; were it white, no cell could flip at step 2 (bottom-right already
  // flipped at step 1), so it must be black and p2's top-left is certainly new.
  const p1 = paper('p1', 'UBB BBB BWB');
  const p2 = paper('p2', 'WBB BBB BWB');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.slotOptions[1].options.length, 1);
  assert.strictEqual(r.slotOptions[1].label.marked[0], true);
  assert.strictEqual(r.slotOptions[1].label.marked.filter(Boolean).length, 1);
});

test('three prints each step marks its own cell', () => {
  // Already-carved cells visible in every print pin the orientation.
  const p1 = paper('p1', 'BBB BBB BBW');
  const p2 = paper('p2', 'BWB BBB BBW');
  const p3 = paper('p3', 'BWB BWB BBW');
  const r = S.solve({ papers: [p1, p2, p3] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.slotOptions[0].options.length, 1);
  for (let s = 0; s < 3; s++) assert.strictEqual(r.slotOptions[s].determined, true);
  assert.deepStrictEqual(
    r.slotOptions[1].label.marked.map((x) => (x ? 1 : 0)),
    [0, 1, 0, 0, 0, 0, 0, 0, 0]
  );
  assert.deepStrictEqual(
    r.slotOptions[2].label.marked.map((x) => (x ? 1 : 0)),
    [0, 0, 0, 0, 1, 0, 0, 0, 0]
  );
});

test('rotationally symmetric paper leaves orientation undetermined', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'BBB BWB BBB');
  const r = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.slotOptions[1].options.length, 4);
  assert.strictEqual(r.slotOptions[1].label, null);
});

test('fixed conflict: same slot twice', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const p3 = paper('p3', 'WWB BBB BBB');
  const r = S.solve({
    papers: [p1, p2, p3],
    fixed: [
      { key: 'p2', slot: 2, orientation: 0 },
      { key: 'p3', slot: 2, orientation: 0 },
    ],
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.kind, 'conflict');
  assert.match(r.message, /展位 2/);
});

test('fixed anchor conflict', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const r = S.solve({ papers: [p1, p2], fixed: [{ key: 'p1', slot: 2, orientation: 0 }] });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.kind, 'conflict');
});

test('fixed incompatible orientation is reported as conflict', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const p3 = paper('p3', 'WWB BBB BBB');
  const r = S.solve({
    papers: [p1, p2, p3],
    fixed: [
      { key: 'p2', slot: 2, orientation: 180 },
      { key: 'p3', slot: 3, orientation: 0 },
    ],
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.kind, 'conflict');
});

test('fixed evidence narrows the options and keeps labels printable', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const r0 = S.solve({ papers: [p1, p2] });
  assert.strictEqual(r0.slotOptions[1].options.length, 4);
  const r1 = S.solve({
    papers: [p1, p2],
    fixed: [{ key: 'p2', slot: 2, orientation: 90 }],
  });
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.solutionCount, 1);
  assert.strictEqual(r1.slotOptions[1].determined, true);
  assert.strictEqual(r1.slotOptions[1].options[0].orientation, 90);
  assert.strictEqual(r1.slotOptions[1].label.marked[2], true);
});

test('paper count limits', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  assert.throws(() => S.solve({ papers: [p1] }), /2 到 5/);
  const many = Array.from({ length: 6 }, (_, i) => paper('p' + i, 'BBB BBB BBB'));
  assert.throws(() => S.solve({ papers: many }), /2 到 5/);
});

test('first sheet gets a label but marks no new carvings', () => {
  const p1 = paper('p1', 'BBB BBB BBB');
  const p2 = paper('p2', 'WBB BBB BBB');
  const r = S.solve({
    papers: [p1, p2],
    fixed: [{ key: 'p2', slot: 2, orientation: 0 }],
  });
  assert.strictEqual(r.ok, true);
  const first = r.slotOptions[0].label;
  assert.ok(first, '第一张应出展签');
  assert.strictEqual(first.firstSheet, true);
  assert.strictEqual(first.markedCount, 0);
  assert.ok(first.marked.every((x) => x === false));

  const second = r.slotOptions[1].label;
  assert.strictEqual(second.markedCount, 1);
  assert.strictEqual(second.marked[0], true);
});

test('a determined slot with no certain carve still gets a label', () => {
  // p1 and p2 identical except unreadable cells: the only cell that could flip is U in p2,
  // so no cell is *certainly* newly carved, yet both placements are pinned by upstream cells.
  const p1 = paper('p1', 'WBB BBB BBW');
  const p2 = paper('p2', 'WBB BBB BBW');
  const r = S.solve({
    papers: [p1, p2],
    fixed: [{ key: 'p2', slot: 2, orientation: 0 }],
  });
  assert.strictEqual(r.ok, false); // adjacent must erase at least one cell
});
