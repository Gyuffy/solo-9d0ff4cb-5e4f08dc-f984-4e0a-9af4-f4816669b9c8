'use strict';

/* UMD：Node 下 require，浏览器下挂到 globalThis.GSBSession。
 * 负责“录入 → 求解 → 采纳/拒绝纸背题记”的会话状态转移，不含任何 DOM 逻辑。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./solver'));
  } else {
    root.GSBSession = factory(root.GSB);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (solver) {
  'use strict';

  function createSession(papers) {
    return {
      papers: papers.map((p) => ({ key: p.key, cells: p.cells.slice() })),
      committedFixed: [], // 上一次成功采纳的纸背题记
      result: null,
    };
  }

  function payload(session, fixed) {
    return {
      papers: session.papers.map((p) => ({ key: p.key, cells: p.cells.slice() })),
      fixed,
    };
  }

  /**
   * 按给定依据求解。
   * 成功：提交依据并返回新结果。
   * 矛盾：不改变已提交的依据与结果，返回原因（界面据此保留原定位与展签）。
   */
  function applyFixed(session, nextFixed) {
    let result;
    try {
      result = solver.solve(payload(session, nextFixed));
    } catch (err) {
      return {
        accepted: false,
        message: err.message,
        result: session.result,
        committedFixed: session.committedFixed.slice(),
      };
    }
    if (!result.ok) {
      return {
        accepted: false,
        message: result.message,
        result: session.result,
        committedFixed: session.committedFixed.slice(),
      };
    }
    session.committedFixed = nextFixed.map((f) => ({ ...f }));
    session.result = result;
    return {
      accepted: true,
      message: null,
      result,
      committedFixed: session.committedFixed.slice(),
    };
  }

  /** 只在墨迹变化后重新求解，沿用已采纳的依据。 */
  function resolve(session) {
    return applyFixed(session, session.committedFixed.slice());
  }

  return { createSession, applyFixed, resolve, payload };
});
