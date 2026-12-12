'use strict';

/* global GSB, GSBSession */

(function () {
  const BLACK = 'B';
  const WHITE = 'W';
  const UNKNOWN = 'U';
  const CYCLE = { B: 'W', W: 'U', U: 'B' };
  const ORIENTATIONS = [0, 90, 180, 270];
  const ORIENTATION_LABEL = {
    0: '0° · 原上沿朝上',
    90: '90° · 原左沿朝上',
    180: '180° · 原下沿朝上',
    270: '270° · 原右沿朝上',
  };
  const POSITION_NAMES = ['左上', '上中', '右上', '左中', '正中', '右中', '左下', '下中', '右下'];
  const MAX_PAPERS = 5;
  const MIN_PAPERS = 2;

  let nextKey = 1;

  const state = {
    papers: [],
    fixed: [],          // 当前界面上生效的题记依据
    committedFixed: [], // 上一次成功求解时采纳的依据
    result: null,
    toastTimer: null,
  };

  const session = GSBSession.createSession([]);

  const els = {
    papers: document.getElementById('papers'),
    add: document.getElementById('add-paper'),
    remove: document.getElementById('remove-paper'),
    solve: document.getElementById('solve'),
    entryError: document.getElementById('entry-error'),
    evidence: document.getElementById('evidence'),
    conflict: document.getElementById('conflict'),
    summary: document.getElementById('summary'),
    slots: document.getElementById('slots'),
    labels: document.getElementById('labels'),
    printSheet: document.getElementById('print-sheet'),
    toast: document.getElementById('toast'),
  };

  function newPaper() {
    return { key: 'p' + nextKey++, cells: new Array(9).fill(BLACK) };
  }

  function addPaper() {
    if (state.papers.length >= MAX_PAPERS) return;
    state.papers.push(newPaper());
    invalidateAndRender();
  }

  function removePaper() {
    if (state.papers.length <= MIN_PAPERS) return;
    const removed = state.papers.pop();
    state.fixed = pruneFixed(state.fixed.filter((f) => f.key !== removed.key));
    state.committedFixed = pruneFixed(state.committedFixed.filter((f) => f.key !== removed.key));
    session.committedFixed = state.committedFixed.map((f) => ({ ...f }));
    session.result = null;
    invalidateAndRender();
  }

  /** 纸样数减少后，丢弃指向不存在展位的依据。 */
  function pruneFixed(fixed) {
    const n = state.papers.length;
    return fixed.filter(
      (f) => state.papers.some((p) => p.key === f.key) && f.slot >= 1 && f.slot <= n
    );
  }

  function invalidateAndRender() {
    state.result = null;
    state.conflict = null;
    els.conflict.hidden = true;
    hideEntryError();
    renderPapers();
    renderEvidence();
    renderResults();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3600);
  }

  function showEntryError(message) {
    els.entryError.textContent = message;
    els.entryError.hidden = false;
  }

  function hideEntryError() {
    els.entryError.hidden = true;
    els.entryError.textContent = '';
  }

  function showConflict(message, kept) {
    if (kept) {
      state.conflict = message;
      els.conflict.textContent = message + ' 已保留原定位与展签。';
      els.conflict.hidden = false;
    } else {
      state.conflict = message;
      els.conflict.textContent = message;
      els.conflict.hidden = false;
    }
  }

  function clearConflict() {
    state.conflict = null;
    els.conflict.hidden = true;
    els.conflict.textContent = '';
  }

  function describeCell(value) {
    return value === BLACK ? '黑' : value === WHITE ? '白' : '看不清';
  }

  // ---------- 录入 ----------

  function renderPapers() {
    els.papers.textContent = '';
    state.papers.forEach((paper, index) => {
      const card = document.createElement('div');
      card.className = 'paper';

      const head = document.createElement('div');
      head.className = 'paper-head';
      const title = document.createElement('span');
      title.className = 'paper-title';
      title.textContent = '纸样 ' + (index + 1);
      head.appendChild(title);
      if (index === 0) {
        const tag = document.createElement('span');
        tag.className = 'paper-tag';
        tag.textContent = '首张 · 上沿朝上';
        head.appendChild(tag);
      }
      card.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'grid';
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', '纸样 ' + (index + 1) + ' 九宫格');
      paper.cells.forEach((value, cellIndex) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cell';
        button.dataset.state = value;
        button.setAttribute(
          'aria-label',
          '纸样 ' + (index + 1) + ' ' + POSITION_NAMES[cellIndex] + '：' + describeCell(value)
        );
        button.title = '点击依次切换 黑 → 白 → 看不清';
        button.addEventListener('click', () => {
          paper.cells[cellIndex] = CYCLE[paper.cells[cellIndex]];
          invalidateAndRender();
        });
        grid.appendChild(button);
      });
      card.appendChild(grid);
      els.papers.appendChild(card);
    });

    els.add.disabled = state.papers.length >= MAX_PAPERS;
    els.remove.disabled = state.papers.length <= MIN_PAPERS;
  }

  // ---------- 纸背题记 ----------

  function fixedFor(key) {
    return state.fixed.find((f) => f.key === key) || null;
  }

  function renderEvidence() {
    els.evidence.textContent = '';
    state.papers.forEach((paper, index) => {
      if (index === 0) {
        const given = document.createElement('div');
        given.className = 'evidence-given';
        given.textContent = '纸样 1（首张）：已确定为展位 1、原上沿朝上。';
        els.evidence.appendChild(given);
        return;
      }

      const fix = fixedFor(paper.key);
      const row = document.createElement('div');
      row.className = 'evidence-row';

      const who = document.createElement('span');
      who.className = 'who';
      who.textContent = '纸样 ' + (index + 1);

      const slotSelect = document.createElement('select');
      slotSelect.setAttribute('aria-label', '纸样 ' + (index + 1) + ' 的展位');
      for (let s = 1; s <= state.papers.length; s++) {
        const opt = document.createElement('option');
        opt.value = String(s);
        opt.textContent = '展位 ' + s;
        slotSelect.appendChild(opt);
      }
      slotSelect.value = fix ? String(fix.slot) : String(firstFreeSlot());

      const oriSelect = document.createElement('select');
      oriSelect.setAttribute('aria-label', '纸样 ' + (index + 1) + ' 的朝向');
      for (const ori of ORIENTATIONS) {
        const opt = document.createElement('option');
        opt.value = String(ori);
        opt.textContent = ORIENTATION_LABEL[ori];
        oriSelect.appendChild(opt);
      }
      oriSelect.value = fix ? String(fix.orientation) : '0';

      const action = document.createElement('button');
      action.type = 'button';
      action.className = fix ? 'btn btn-small btn-quiet' : 'btn btn-small';
      action.textContent = fix ? '解除依据' : '凭题记固定';
      action.addEventListener('click', () => {
        if (fixedFor(paper.key)) {
          removeEvidence(paper.key);
        } else {
          applyEvidence({
            key: paper.key,
            slot: Number(slotSelect.value),
            orientation: Number(oriSelect.value),
          });
        }
      });

      slotSelect.addEventListener('change', () => {
        if (!fixedFor(paper.key)) return;
        applyEvidence({
          key: paper.key,
          slot: Number(slotSelect.value),
          orientation: Number(oriSelect.value),
        });
      });
      oriSelect.addEventListener('change', () => {
        if (!fixedFor(paper.key)) return;
        applyEvidence({
          key: paper.key,
          slot: Number(slotSelect.value),
          orientation: Number(oriSelect.value),
        });
      });

      row.append(who, slotSelect, oriSelect, action);
      els.evidence.appendChild(row);
    });

    if (state.fixed.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = '尚未凭题记固定任何纸样。';
      els.evidence.appendChild(empty);
    }
  }

  function firstFreeSlot() {
    const taken = new Set(state.fixed.map((f) => f.slot));
    for (let s = 2; s <= state.papers.length; s++) {
      if (!taken.has(s)) return s;
    }
    return 2;
  }

  function removeEvidence(key) {
    const next = pruneFixed(state.fixed.filter((f) => f.key !== key));
    evaluate(next, { fromEvidence: true, change: '解除' });
  }

  function applyEvidence(candidate) {
    const next = state.fixed.filter((f) => f.key !== candidate.key);
    next.push(candidate);
    evaluate(next, { fromEvidence: true, change: '固定' });
  }

  // ---------- 求解 ----------

  function evaluate(nextFixed, opts) {
    const options = opts || {};
    // 将当前录入同步进会话，再按拟议依据求解。
    session.papers = state.papers.map((p) => ({ key: p.key, cells: p.cells.slice() }));
    const outcome = GSBSession.applyFixed(session, nextFixed);

    if (!outcome.accepted) {
      if (options.fromEvidence) {
        rejectEvidence(outcome.message);
      } else {
        clearConflict();
        state.result = null;
        showEntryError(outcome.message);
        renderResults();
      }
      return;
    }

    clearConflict();
    hideEntryError();
    state.fixed = outcome.committedFixed.slice();
    state.committedFixed = outcome.committedFixed.slice();
    state.result = outcome.result;
    renderEvidence();
    renderResults();
    if (options.fromEvidence) {
      showToast('已' + options.change + '题记依据，展位与展签已更新');
    }
  }

  /** 新指定的依据有矛盾：提示原因，保留原定位和已出展签，控件回退。 */
  function rejectEvidence(reason) {
    const kept = Boolean(state.result);
    state.fixed = state.committedFixed.slice();
    renderEvidence();
    showConflict(reason, kept);
    showToast('新的题记依据有矛盾，未采纳');
  }

  function solveFromButton() {
    evaluate(state.fixed.slice(), {});
  }

  // ---------- 结果 ----------

  function renderResults() {
    els.summary.textContent = '';
    els.slots.textContent = '';
    els.labels.textContent = '';

    if (!state.result) {
      const hint = document.createElement('p');
      hint.className = 'empty';
      hint.textContent = '录入墨迹后点击「生成展位与展签」。';
      els.summary.appendChild(hint);
      return;
    }

    const result = state.result;
    const summary = document.createElement('p');
    summary.className = 'summary';
    const strong = document.createElement('strong');
    strong.textContent = String(result.solutionCount);
    summary.append(
      '共找到 ',
      strong,
      ' 种可行摆法（首张固定在展位 1、原上沿朝上）。每个展位列出全部可能的纸号与朝向组合；' +
        '纸号与朝向都唯一时才生成展签。'
    );
    els.summary.appendChild(summary);

    result.slotOptions.forEach((slot) => {
      const card = document.createElement('div');
      card.className = 'slot';

      const head = document.createElement('div');
      head.className = 'slot-head';
      const title = document.createElement('span');
      title.className = 'slot-title';
      title.textContent = '展位 ' + slot.slot;
      const badge = document.createElement('span');
      badge.className = 'badge ' + (slot.determined ? 'done' : 'open');
      badge.textContent = slot.determined
        ? '纸号与朝向已确定'
        : '尚有 ' + slot.options.length + ' 种可能';
      head.append(title, badge);
      card.appendChild(head);

      const list = document.createElement('ul');
      list.className = 'options';
      slot.options.forEach((opt) => {
        const li = document.createElement('li');
        li.className = 'option' + (slot.determined ? ' picked' : '');
        const name = document.createElement('span');
        name.textContent = '纸样 ' + opt.paperNumber;
        const ori = document.createElement('span');
        ori.className = 'ori';
        ori.textContent = ORIENTATION_LABEL[opt.orientation];
        li.append(name, ori);
        list.appendChild(li);
      });
      card.appendChild(list);
      els.slots.appendChild(card);
    });

    renderLabels(result);
  }

  function renderLabels(result) {
    const determinedSlots = result.slotOptions.filter((s) => s.label);

    if (determinedSlots.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'empty';
      hint.textContent = '目前没有纸号与朝向都确定的展位，因此不出展签。';
      els.labels.appendChild(hint);
      return;
    }

    const bar = document.createElement('div');
    bar.className = 'row no-print';
    const printAll = document.createElement('button');
    printAll.type = 'button';
    printAll.className = 'btn btn-primary';
    printAll.textContent = '打印全部展签';
    printAll.addEventListener('click', () => printLabels(determinedSlots));
    bar.appendChild(printAll);
    els.labels.appendChild(bar);

    const blank = determinedSlots.filter((s) => s.label.markedCount === 0);
    if (blank.length > 0) {
      const note = document.createElement('p');
      note.className = 'empty';
      note.textContent =
        '有的展位纸号与朝向已确定，但没有任何一格在所有可行摆放与墨迹补全下都确定是本步新刻。' +
        '首张没有前一印可比，其展签只标明展位与朝向。';
      els.labels.appendChild(note);
    }

    determinedSlots.forEach((slot) => {
      els.labels.appendChild(labelCard(slot));
    });
  }

  function boldSpan(text, className) {
    const span = document.createElement('b');
    if (className) span.className = className;
    span.textContent = text;
    return span;
  }

  function labelCard(slot) {
    const label = slot.label;
    const paper = state.papers.find((p) => p.key === label.key);
    const oriented = GSB.orientCells(paper.cells, label.orientation);
    const markedCount = label.marked.filter(Boolean).length;

    const card = document.createElement('article');
    card.className = 'label-card';

    const head = document.createElement('div');
    head.className = 'label-head';
    const title = document.createElement('span');
    title.className = 'label-title';
    title.textContent = '展签 · 展位 ' + slot.slot + '（第 ' + slot.slot + ' 刀之后）';
    const meta = document.createElement('span');
    meta.className = 'label-meta';
    meta.textContent = '纸样 ' + label.paperNumber + ' · ' + ORIENTATION_LABEL[label.orientation];
    head.append(title, meta);
    card.appendChild(head);

    const body = document.createElement('div');
    body.className = 'label-body';

    const mini = document.createElement('div');
    mini.className = 'mini-grid';
    mini.setAttribute('role', 'img');
    const markedNames = [];
    for (let c = 0; c < 9; c++) {
      const cell = document.createElement('div');
      cell.className = 'mini-cell';
      if (label.marked[c]) {
        cell.classList.add('is-marked');
        cell.textContent = '新刻';
        markedNames.push(POSITION_NAMES[c]);
      } else if (oriented[c] === WHITE) {
        cell.classList.add('is-carved');
        cell.textContent = '白';
      } else if (oriented[c] === UNKNOWN) {
        cell.textContent = '?';
      } else {
        cell.textContent = '黑';
      }
      mini.appendChild(cell);
    }
    mini.setAttribute(
      'aria-label',
      '展位 ' + slot.slot + ' 九宫格；确定新刻的格：' +
        (markedNames.length ? markedNames.join('、') : '无')
    );

    const note = document.createElement('div');
    const p = document.createElement('p');
    p.className = 'label-note';
    if (markedCount > 0) {
      p.append(
        '本步',
        boldSpan(String(markedCount), 'count'),
        ' 格确定新刻：' + markedNames.join('、') +
          '。这些格在所有可行摆放与墨迹补全下都由黑转白。'
      );
    } else if (label.firstSheet) {
      p.className = 'label-note';
      p.textContent = '首张没有前一印可比，无法断定哪一格是本步新刻；此签只标展位与朝向。';
    } else {
      p.className = 'label-note empty';
      p.textContent = '此展位无可确定新刻的格，此签只标展位与朝向。';
    }
    note.appendChild(p);

    const actions = document.createElement('div');
    actions.className = 'actions no-print';
    const print = document.createElement('button');
    print.type = 'button';
    print.className = 'btn btn-small';
    print.textContent = '打印此展签';
    print.addEventListener('click', () => printLabels([slot]));
    actions.appendChild(print);
    note.appendChild(actions);

    body.append(mini, note);
    card.appendChild(body);
    return card;
  }

  // ---------- 打印 ----------

  /** 把待打印的展签铺到打印专用区域，返回张数。slotsToPrint 省略时取全部已定展签。 */
  function buildPrintSheet(slotsToPrint) {
    const result = state.result;
    els.printSheet.textContent = '';
    if (!result) return 0;
    const list = Array.isArray(slotsToPrint) ? slotsToPrint : result.slotOptions;
    let printed = 0;
    list.forEach((slot) => {
      if (!slot.label) return;
      printed++;
      els.printSheet.appendChild(printCard(slot));
    });
    return printed;
  }

  function printLabels(slotsToPrint) {
    const printed = buildPrintSheet(slotsToPrint);
    if (printed === 0) {
      showToast('没有可打印的展签：尚无纸号与朝向都确定的展位');
      return;
    }
    window.print();
  }

  function printCard(slot) {
    const label = slot.label;
    const paper = state.papers.find((p) => p.key === label.key);
    const oriented = GSB.orientCells(paper.cells, label.orientation);
    const card = document.createElement('article');
    card.className = 'print-card';

    const h2 = document.createElement('h2');
    h2.textContent = '展位 ' + slot.slot + ' · 第 ' + slot.slot + ' 刀之后';
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent =
      '纸样 ' + label.paperNumber + ' · ' + ORIENTATION_LABEL[label.orientation] +
      ' · 首张为展位 1，原上沿朝上';
    card.append(h2, meta);

    const grid = document.createElement('div');
    grid.className = 'print-grid';
    const names = [];
    for (let c = 0; c < 9; c++) {
      const cell = document.createElement('div');
      cell.className = 'print-cell';
      if (label.marked[c]) {
        cell.classList.add('is-marked');
        cell.textContent = '新刻';
        names.push(POSITION_NAMES[c]);
      } else if (oriented[c] === WHITE) {
        cell.textContent = '白';
      } else if (oriented[c] === UNKNOWN) {
        cell.textContent = '看不清';
      } else {
        cell.textContent = '黑';
      }
      grid.appendChild(cell);
    }
    card.appendChild(grid);

    const note = document.createElement('p');
    note.className = 'print-note';
    if (names.length > 0) {
      note.textContent =
        '本步确定新刻 ' + names.length + ' 格：' + names.join('、') +
        '。加粗格在所有可行摆放与墨迹补全下均由黑转白。';
    } else if (slot.slot === 1) {
      note.textContent = '首张没有前一印可比，无法断定哪一格是本步新刻；此签仅标明展位与朝向。';
    } else {
      note.textContent = '此步没有在所有可行摆放与墨迹补全下都确定新刻的格；此签仅标明展位与朝向。';
    }
    card.appendChild(note);
    return card;
  }

  els.add.addEventListener('click', addPaper);
  els.remove.addEventListener('click', removePaper);
  els.solve.addEventListener('click', solveFromButton);

  // 直接 Ctrl+P 时也把已定展签铺到打印页。
  window.addEventListener('beforeprint', () => {
    buildPrintSheet();
  });

  state.papers.push(newPaper());
  state.papers.push(newPaper());
  renderPapers();
  renderEvidence();
  renderResults();
})();
