'use strict';

/* UMD：Node 下 require，浏览器下挂到 globalThis.GSB。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GSB = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

/**
 * 九宫格木版试印样排序求解器。
 *
 * 模型
 * ----
 * 木版 3x3，未刻处沾墨印黑，刻掉处留白。下刀只增不减，所以同一格沿
 * 下刀先后必为 B...B W...W，存在一个翻转步 t（第 t 张起为白；t = n+1
 * 表示这组样张里始终未翻白）。相邻两张之间“至少一格由黑变白”即：
 * 每个边界 k（第 k 张与第 k+1 张之间）至少有一格 t = k+1。
 *
 * 看不清的格 (U) 可真可白。给定摆法后，每个格子可取的 t 是一个区间：
 *   t > 最后一次观测到 B 的步数，t <= 最早一次观测到 W 的步数。
 * 每个边界需由不同格子承担，故用二分图匹配判定可行性。
 */

const SIZE = 3;
const NCELLS = SIZE * SIZE;
const BLACK = 'B';
const WHITE = 'W';
const UNKNOWN = 'U';
const ORIENTATIONS = [0, 90, 180, 270];

// 纸张顺时针旋转后“朝上的纸边”
const UP_EDGE = {
  0: '原上沿朝上',
  90: '原左沿朝上',
  180: '原下沿朝上',
  270: '原右沿朝上',
};

function normalizeCell(value) {
  if (value === BLACK || value === WHITE || value === UNKNOWN) return value;
  if (value === null || value === undefined) return UNKNOWN;
  const s = String(value).trim().toUpperCase();
  if (s === 'B' || s === 'BLACK' || s === '黑' || s === '#') return BLACK;
  if (s === 'W' || s === 'WHITE' || s === '白' || s === '.') return WHITE;
  if (s === 'U' || s === 'UNKNOWN' || s === '?') return UNKNOWN;
  throw new Error('无法识别的格子取值: ' + value);
}

function normalizeCells(cells) {
  if (!Array.isArray(cells) || cells.length !== NCELLS) {
    throw new Error('每张纸样必须恰好有 9 个格子');
  }
  return cells.map(normalizeCell);
}

/** 录入格 index 顺时针旋转 turns 个 90 度后落在九宫格中的位置。 */
function rotateIndex(index, turns) {
  let r = Math.floor(index / SIZE);
  let c = index % SIZE;
  for (let t = 0; t < turns; t++) {
    const nr = c;
    const nc = SIZE - 1 - r;
    r = nr;
    c = nc;
  }
  return r * SIZE + c;
}

/** 返回纸张按 orientation 摆放后的 9 格（下标为展位上的位置）。 */
function orientCells(cells, orientation) {
  const turns = ORIENTATIONS.indexOf(orientation);
  if (turns < 0) throw new Error('朝向必须是 0/90/180/270');
  const out = new Array(NCELLS).fill(UNKNOWN);
  for (let i = 0; i < NCELLS; i++) out[rotateIndex(i, turns)] = cells[i];
  return out;
}

function normalizeOrientation(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!ORIENTATIONS.includes(n)) throw new Error('朝向必须是 0/90/180/270');
  return n;
}

/**
 * 单个格子在给定观测序列下允许的翻转步 t 区间 [lo, hi]。
 * 无观测时 [1, n+1]。
 */
function intervalFor(observations, n) {
  let lastBlack = 0;
  let firstWhite = n + 1;
  for (let s = 1; s <= n; s++) {
    const obs = observations[s - 1];
    if (obs === BLACK) lastBlack = Math.max(lastBlack, s);
    else if (obs === WHITE) firstWhite = Math.min(firstWhite, s);
  }
  return { lo: lastBlack + 1, hi: firstWhite };
}

/**
 * 二分图匹配：边界 2..n 各需一个不同格子，且格子的 t 区间包含该边界。
 * excludedCell 的 t 若已固定，则不再参与匹配；fixedValue 若是一个边界，
 * 它会自动覆盖该边界。
 */
function canMatch(intervals, n, excludedCell, fixedValue) {
  const boundaries = [];
  for (let b = 2; b <= n; b++) {
    if (fixedValue !== undefined && b === fixedValue) continue;
    boundaries.push(b);
  }
  if (boundaries.length === 0) return true;

  const cellToBoundary = new Map();
  function augment(b, seen) {
    for (let i = 0; i < NCELLS; i++) {
      if (i === excludedCell) continue;
      const { lo, hi } = intervals[i];
      if (b < lo || b > hi) continue;
      if (seen.has(i)) continue;
      seen.add(i);
      if (!cellToBoundary.has(i)) {
        cellToBoundary.set(i, b);
        return true;
      }
      const other = cellToBoundary.get(i);
      if (augment(other, seen)) {
        cellToBoundary.set(i, b);
        return true;
      }
    }
    return false;
  }
  for (const b of boundaries) {
    if (!augment(b, new Set())) return false;
  }
  return true;
}

/** 整个摆法是否存在至少一种墨迹补全，使所有相邻约束成立。 */
function feasible(intervals, n) {
  for (let i = 0; i < NCELLS; i++) {
    if (intervals[i].lo > intervals[i].hi) return false;
  }
  return canMatch(intervals, n, -1);
}

/**
 * 第 step 步的第 cell 格是否在所有补全下都“恰好这一步新刻”（t = step）。
 * 需要：t = step 可行；且任何 t != step 都不可行。
 */
function isNewlyCarved(intervals, n, cell, step) {
  const { lo, hi } = intervals[cell];
  if (step < lo || step > hi) return false;
  if (!canMatch(intervals, n, cell, step)) return false;
  for (let t = lo; t <= hi; t++) {
    if (t === step) continue;
    if (canMatch(intervals, n, cell, t)) return false;
  }
  return true;
}

/**
 * 枚举全部摆法。
 *
 * input.papers: [{ key, cells:[9] }]，papers[0] 为首张。
 * input.fixed:  [{ key, slot, orientation }]，slot 从 1 开始。
 *
 * 首张固定：展位 1、朝向 0。其余纸张可占任意空展位，可转 0/90/180/270。
 */
function solve(input) {
  const papers = (input.papers || []).map((p) => ({
    key: String(p.key),
    cells: normalizeCells(p.cells),
  }));
  const n = papers.length;
  if (n < 2 || n > 5) throw new Error('纸样数量必须为 2 到 5 张');
  const fixed = (input.fixed || []).map((f) => ({
    key: String(f.key),
    slot: Number(f.slot),
    orientation: normalizeOrientation(f.orientation),
  }));
  if (fixed.some((f) => !Number.isInteger(f.slot) || f.slot < 1 || f.slot > n)) {
    throw new Error('固定展位必须在 1 到 ' + n + ' 之间');
  }
  if (fixed.some((f) => f.orientation === null)) throw new Error('固定时必须给出朝向');

  const keys = new Set(papers.map((p) => p.key));
  if (keys.size !== n) throw new Error('纸样标识重复');
  const fixedByKey = new Map();
  for (const f of fixed) {
    if (!keys.has(f.key)) throw new Error('固定的纸样不存在: ' + f.key);
    if (fixedByKey.has(f.key)) throw new Error('同一张纸样被固定了两次');
    fixedByKey.set(f.key, f);
  }
  const fixedSlots = new Map();
  for (const f of fixed) {
    if (fixedSlots.has(f.slot)) {
      return {
        ok: false,
        kind: 'conflict',
        message:
          '展位 ' + f.slot + ' 被纸样 ' +
          labelFor(papers, fixedSlots.get(f.slot)) + ' 和纸样 ' +
          labelFor(papers, f.key) + ' 同时占用，无法同时固定。',
        conflicts: [fixedSlots.get(f.slot), f.key],
        slotOptions: [],
        solutionCount: 0,
      };
    }
    fixedSlots.set(f.slot, f.key);
  }

  // 首张必须占展位 1、朝向 0。
  const anchor = papers[0];
  const anchorFix = fixedByKey.get(anchor.key);
  if (anchorFix && (anchorFix.slot !== 1 || anchorFix.orientation !== 0)) {
    return {
      ok: false,
      kind: 'conflict',
      message: '首张已确定为展位 1、原上沿朝上，不能固定到其他展位或朝向。',
      conflicts: [anchor.key],
      slotOptions: [],
      solutionCount: 0,
    };
  }
  for (const f of fixed) {
    if (f.slot === 1 && f.key !== anchor.key) {
      return {
        ok: false,
        kind: 'conflict',
        message: '展位 1 必须是首张（纸样 ' + labelFor(papers, anchor.key) + '），不能固定为纸样 ' +
          labelFor(papers, f.key) + '。',
        conflicts: [f.key],
        slotOptions: [],
        solutionCount: 0,
      };
    }
  }

  // 每张纸每个朝向的格子
  const oriented = papers.map((p) => {
    const byOrientation = new Map();
    for (const o of ORIENTATIONS) byOrientation.set(o, orientCells(p.cells, o));
    return byOrientation;
  });

  const allowedOrientations = (pi) => {
    const p = papers[pi];
    const f = fixedByKey.get(p.key);
    if (pi === 0) return [0];
    if (f) return [f.orientation];
    return ORIENTATIONS.slice();
  };
  const allowedSlots = (pi) => {
    const f = fixedByKey.get(papers[pi].key);
    if (pi === 0) return [1];
    if (f) return [f.slot];
    return Array.from({ length: n }, (_, i) => i + 1).filter((s) => s !== 1);
  };

  const solutions = [];
  const slots = new Array(n + 1).fill(null); // 1..n -> {pi, orientation}
  const usedSlots = new Array(n + 1).fill(false);

  function dfs(paperIdx) {
    if (paperIdx === n) {
      const obs = new Array(NCELLS).fill(null).map(() => new Array(n));
      for (let s = 1; s <= n; s++) {
        const { pi, orientation } = slots[s];
        const cells = oriented[pi].get(orientation);
        for (let c = 0; c < NCELLS; c++) obs[c][s - 1] = cells[c];
      }
      const intervals = obs.map((o) => intervalFor(o, n));
      if (feasible(intervals, n)) {
        solutions.push({
          slots: slots.slice(1).map((x) => ({ pi: x.pi, orientation: x.orientation })),
          intervals,
        });
      }
      return;
    }
    for (const slot of allowedSlots(paperIdx)) {
      if (usedSlots[slot]) continue;
      const pi = paperIdx;
      for (const orientation of allowedOrientations(pi)) {
        usedSlots[slot] = true;
        slots[slot] = { pi, orientation };
        dfs(paperIdx + 1);
        slots[slot] = null;
        usedSlots[slot] = false;
      }
    }
  }
  dfs(0);

  if (solutions.length === 0) {
    return {
      ok: false,
      kind: fixed.length > 0 ? 'conflict' : 'unsolvable',
      message: fixed.length > 0
        ? '这些固定条件与墨迹观测矛盾，没有任何可行摆法。'
        : '按当前墨迹观测找不到可行摆法，请检查录入的格子。',
      conflicts: [],
      slotOptions: [],
      solutionCount: 0,
    };
  }

  // 每个展位的 (纸号, 朝向) 组合
  const slotOptions = [];
  for (let s = 1; s <= n; s++) {
    const seen = new Map();
    for (const sol of solutions) {
      const { pi, orientation } = sol.slots[s - 1];
      const key = pi + '|' + orientation;
      if (!seen.has(key)) {
        seen.set(key, {
          key: papers[pi].key,
          paperNumber: pi + 1,
          orientation,
          upEdge: UP_EDGE[orientation],
          solutionCount: 0,
        });
      }
      seen.get(key).solutionCount++;
    }
    const options = [...seen.values()].sort(
      (a, b) => a.paperNumber - b.paperNumber || a.orientation - b.orientation
    );
    slotOptions.push({
      slot: s,
      options,
      determined: options.length === 1,
    });
  }

  // 为“纸号与朝向都已确定”的展位生成展签。
  // 首张之前的状态没有任何记录，故无法断定某格“这一步新刻”，首张不标格；
  // 其余展位只标在全部可行摆法与墨迹补全下都确定为该步由黑转白的格。
  for (const so of slotOptions) {
    if (!so.determined) {
      so.label = null;
      continue;
    }
    const { key, orientation, paperNumber, upEdge } = so.options[0];
    const marked = new Array(NCELLS).fill(false);
    const relevant = solutions.filter((sol) => {
      const x = sol.slots[so.slot - 1];
      return papers[x.pi].key === key && x.orientation === orientation;
    });
    if (so.slot !== 1) {
      marked.fill(true);
      for (const sol of relevant) {
        for (let c = 0; c < NCELLS; c++) {
          if (!isNewlyCarved(sol.intervals, n, c, so.slot)) marked[c] = false;
        }
      }
    }
    so.label = {
      paperNumber,
      key,
      orientation,
      upEdge,
      step: so.slot,
      marked,
      markedCount: marked.filter(Boolean).length,
      solutionCount: relevant.length,
      firstSheet: so.slot === 1,
    };
  }

  return {
    ok: true,
    kind: 'ok',
    solutionCount: solutions.length,
    slotOptions,
    arrangements: solutions.map((sol) => ({
      slots: sol.slots.map((x, i) => ({
        slot: i + 1,
        paperNumber: x.pi + 1,
        key: papers[x.pi].key,
        orientation: x.orientation,
        upEdge: UP_EDGE[x.orientation],
      })),
    })),
    papers: papers.map((p, i) => ({
      key: p.key,
      number: i + 1,
      cells: p.cells,
      first: i === 0,
    })),
    fixed,
  };
}

function labelFor(papers, key) {
  const i = papers.findIndex((p) => p.key === key);
  return i >= 0 ? String(i + 1) : String(key);
}

  return {
    SIZE,
    NCELLS,
    BLACK,
    WHITE,
    UNKNOWN,
    ORIENTATIONS,
    UP_EDGE,
    normalizeCell,
    normalizeCells,
    normalizeOrientation,
    rotateIndex,
    orientCells,
    intervalFor,
    canMatch,
    feasible,
    isNewlyCarved,
    solve,
  };
});
