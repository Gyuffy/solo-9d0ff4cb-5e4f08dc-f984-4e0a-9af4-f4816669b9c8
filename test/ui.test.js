'use strict';

/**
 * 极简 DOM 冒烟测试：用最小假 DOM 运行 public/app.js，验证渲染与交互不抛错。
 * 只覆盖结构，不覆盖视觉。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const S = require('../lib/solver');
const Session = require('../lib/session');

class FakeNode {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this._classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this._classes.add(n)),
      remove: (...names) => names.forEach((n) => this._classes.delete(n)),
      contains: (n) => this._classes.has(n),
      toggle: (n) => (this._classes.has(n) ? this._classes.delete(n) : this._classes.add(n)),
    };
    this._text = '';
    this.className = '';
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.type = '';
    this.title = '';
  }
  get textContent() {
    if (this.children.length === 0) return this._text;
    return this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v);
  }
  set innerHTML(v) {
    this._html = String(v);
  }
  get innerHTML() {
    return this._html || '';
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...items) {
    for (const item of items) {
      if (typeof item === 'string') {
        this.appendText(item);
      } else {
        this.appendChild(item);
      }
    }
  }
  appendText(text) {
    const t = new FakeNode('#text');
    t._text = String(text);
    t.parentNode = this;
    this.children.push(t);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name];
  }
  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }
  dispatch(type) {
    for (const fn of this.listeners[type] || []) fn({ target: this });
  }
  querySelectorAll(predicate) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.tagName !== '#TEXT' && predicate(child)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

function makeDocument() {
  const ids = [
    'papers', 'add-paper', 'remove-paper', 'solve', 'entry-error',
    'evidence', 'conflict', 'summary', 'slots', 'labels', 'print-sheet', 'toast',
  ];
  const nodes = {};
  for (const id of ids) {
    const node = new FakeNode('div');
    node.id = id;
    nodes[id] = node;
  }
  return {
    nodes,
    getElementById: (id) => nodes[id] || null,
    createElement: (tag) => new FakeNode(tag),
    createTextNode: (text) => {
      const n = new FakeNode('#text');
      n._text = String(text);
      return n;
    },
  };
}

function loadApp() {
  const doc = makeDocument();
  const sandbox = {
    document: doc,
    window: { print() {}, addEventListener() {}, removeEventListener() {} },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../lib/solver.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../lib/session.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8'), sandbox);
  return { doc, sandbox };
}

test('app boots with two blank papers and renders grids', () => {
  const { doc } = loadApp();
  const cards = doc.nodes.papers.children;
  assert.strictEqual(cards.length, 2);
  const cells = doc.nodes.papers.querySelectorAll((n) => n.className === 'cell');
  assert.strictEqual(cells.length, 18);
  for (const cell of cells) assert.strictEqual(cell.dataset.state, 'B');
});

test('clicking a cell cycles B -> W -> U -> B', () => {
  const { doc } = loadApp();
  const cellAt = () => doc.nodes.papers.querySelectorAll((n) => n.className === 'cell')[0];
  cellAt().dispatch('click');
  assert.strictEqual(cellAt().dataset.state, 'W');
  cellAt().dispatch('click');
  assert.strictEqual(cellAt().dataset.state, 'U');
  cellAt().dispatch('click');
  assert.strictEqual(cellAt().dataset.state, 'B');
});

test('add/remove paper respects 2..5 bounds', () => {
  const { doc } = loadApp();
  doc.nodes['add-paper'].dispatch('click');
  doc.nodes['add-paper'].dispatch('click');
  doc.nodes['add-paper'].dispatch('click');
  assert.strictEqual(doc.nodes.papers.children.length, 5);
  assert.strictEqual(doc.nodes['add-paper'].disabled, true);
  doc.nodes['remove-paper'].dispatch('click');
  doc.nodes['remove-paper'].dispatch('click');
  doc.nodes['remove-paper'].dispatch('click');
  assert.strictEqual(doc.nodes.papers.children.length, 2);
  assert.strictEqual(doc.nodes['remove-paper'].disabled, true);
});

test('solve renders slot options and labels', () => {
  const { doc } = loadApp();
  const cells = doc.nodes.papers.querySelectorAll((n) => n.className === 'cell');
  // paper 2: first cell white (black otherwise)
  cells[9].dispatch('click');
  doc.nodes.solve.dispatch('click');
  const slotText = doc.nodes.slots.textContent;
  assert.match(slotText, /展位 1/);
  assert.match(slotText, /展位 2/);
  assert.match(slotText, /尚有 4 种可能/);
  // First sheet has no certain new carvings, so no printable label.
  assert.match(doc.nodes.labels.textContent, /没有任何一格在所有可行摆放与墨迹补全下都确定是本步新刻/);
});

test('conflicting evidence keeps previous result and shows reason', () => {
  const { doc } = loadApp();
  const cells = doc.nodes.papers.querySelectorAll((n) => n.className === 'cell');
  cells[0].dispatch('click');  // p1 top-left already white
  cells[9].dispatch('click');  // p2 top-left white
  cells[10].dispatch('click'); // p2 top-middle white
  doc.nodes.solve.dispatch('click');
  const before = doc.nodes.slots.textContent;

  const p2Row = doc.nodes.evidence.children[1];
  const selects = p2Row.children.filter((n) => n.tagName === 'SELECT');
  const action = p2Row.children.find((n) => n.tagName === 'BUTTON');
  assert.ok(selects.length >= 2);
  selects[0].value = '2';
  selects[1].value = '180';
  action.dispatch('click');
  assert.match(doc.nodes.conflict.textContent, /矛盾/);
  assert.match(doc.nodes.conflict.textContent, /保留原定位与展签/);
  assert.strictEqual(doc.nodes.slots.textContent, before);
});

test('valid evidence narrows a slot to determined and shows a label', () => {
  const { doc } = loadApp();
  const cells = doc.nodes.papers.querySelectorAll((n) => n.className === 'cell');
  cells[9].dispatch('click'); // p2 top-left white; p1 stays all black
  doc.nodes.solve.dispatch('click');
  assert.match(doc.nodes.slots.textContent, /尚有 4 种可能/);

  const p2Row = doc.nodes.evidence.children[1];
  const selects = p2Row.children.filter((n) => n.tagName === 'SELECT');
  const action = p2Row.children.find((n) => n.tagName === 'BUTTON');
  selects[0].value = '2';
  selects[1].value = '0';
  action.dispatch('click');
  assert.strictEqual(doc.nodes.conflict.hidden, true);
  assert.match(doc.nodes.slots.textContent, /纸号与朝向已确定/);
  assert.match(doc.nodes.labels.textContent, /本步/);
  assert.match(doc.nodes.labels.textContent, /左上/);
});

test('removing evidence withdraws its label', () => {
  const { doc } = loadApp();
  const cells = doc.nodes.papers.querySelectorAll((n) => n.className === 'cell');
  cells[9].dispatch('click');
  doc.nodes.solve.dispatch('click');
  const p2Row = doc.nodes.evidence.children[1];
  const selects = p2Row.children.filter((n) => n.tagName === 'SELECT');
  const action = p2Row.children.find((n) => n.tagName === 'BUTTON');
  selects[0].value = '2';
  selects[1].value = '0';
  action.dispatch('click');
  assert.match(doc.nodes.labels.textContent, /格确定新刻/);

  const action2 = doc.nodes.evidence.children[1].children.find((n) => n.tagName === 'BUTTON');
  action2.dispatch('click');
  assert.doesNotMatch(doc.nodes.labels.textContent, /格确定新刻/);
  assert.match(doc.nodes.labels.textContent, /没有任何一格在所有可行摆放与墨迹补全下都确定是本步新刻/);
});
