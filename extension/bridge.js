// 위하고 길잡이 — 페이지 쪽(MAIN world) 도우미.
// 위하고 표는 RealGrid(캔버스)라 칸이 DOM에 없음 → 표의 React 인스턴스에서 gridView를 찾아 '표·칸의 화면 위치'와 '줄 수·열 이름'만 알려 줌.
// 읽기만 함: 줄을 고르거나 값을 바꾸는 함수는 부르지 않음. 표 안의 값(이름·금액)은 밖으로 내보내지 않음.
(() => {
  'use strict';
  if (window.top !== window || window.__wgGuideBridge) return;
  window.__wgGuideBridge = 1;

  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // 급여계산기 wehago-tax.js gInst / wehago-pay.js K 와 같은 방법(실제 화면으로 확인된 것)
  function inst(el) {
    const fk = Object.keys(el).find(k => k.startsWith('__react')); if (!fk) return null;
    let o = el[fk];
    for (let i = 0; i < 14 && o; i++) {
      const I = o._instance || o.stateNode;
      if (I && typeof I === 'object') {
        if (I._gridView && I._dataProvider) return { gv: I._gridView, dp: I._dataProvider };
        if (el.id && I['gridView_' + el.id]) return { gv: I['gridView_' + el.id], dp: I['dataProvider_' + el.id] };
      }
      o = o._currentElement ? o._currentElement._owner : o.return;
    }
    return null;
  }
  const gridEls = () => [...document.querySelectorAll('.realgrid_z,[id$=grid],[id$=grid_view],[id*=Grid]')].filter(e => vis(e) && e.querySelector('canvas'));
  const colNames = g => { try { return g.gv.getColumnNames() || []; } catch (e) { return []; } };
  // a.grid = 표 id, a.has = 그 열 이름이 있는 표(id 없는 표용)
  function pick(a) {
    if (a.grid) { const el = document.getElementById(a.grid); const g = el && vis(el) && inst(el); return g ? Object.assign(g, { el }) : null; }
    if (a.has) { for (const el of gridEls()) { const g = inst(el); if (g && colNames(g).includes(a.has)) return Object.assign(g, { el }); } }
    return null;
  }
  const box = r => ({ x: r.x, y: r.y, w: r.width, h: r.height });

  // 표 위치 + (col이 있으면) 칸 위치. row: 숫자 | 'cur'(지금 줄, 기본) | 'last'(맨 아래 줄)
  function cell(a) {
    const g = pick(a); if (!g) return null;
    const out = { grid: box(g.el.getBoundingClientRect()), rows: 0 };
    try { out.rows = g.dp ? g.dp.getRowCount() : 0; } catch (e) { }
    if (!a.col || !out.rows) return out;
    let row = 0;
    try { const c = g.gv.getCurrent && g.gv.getCurrent(); if (c && c.itemIndex >= 0) row = c.itemIndex; } catch (e) { }
    if (typeof a.row === 'number') row = a.row; else if (a.row === 'last') row = out.rows - 1;
    try {
      const b = g.gv.getCellBounds(row, a.col, true);   // 화면 좌표(2026-12-03·12-07 확인)
      if (b && b.width > 0 && b.height > 0) out.cell = { x: b.x, y: b.y, w: b.width, h: b.height };
    } catch (e) { }
    return out;
  }
  // 화면 구조 저장용: 표 id · 위치 · 줄 수 · 열 이름과 머리글(값은 빼고)
  function grids() {
    const out = [];
    for (const el of gridEls()) {
      const g = inst(el); if (!g) continue;
      let n = 0; try { n = g.dp.getRowCount(); } catch (e) { }
      const cols = colNames(g).map(c => { let h = ''; try { const p = g.gv.getColumnProperty(c, 'header'); h = (p && (p.text || p)) || ''; } catch (e) { } return { col: c, head: typeof h === 'string' ? h.slice(0, 30) : '' }; });
      const r = el.getBoundingClientRect();
      out.push({ id: el.id || '', rows: n, cols, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return out;
  }

  window.addEventListener('message', e => {
    if (e.source !== window) return;
    const m = e.data && e.data.__wgGuideReq; if (!m || typeof m !== 'object') return;
    let res = null;
    try { if (m.op === 'cell') res = cell(m); else if (m.op === 'grids') res = grids(); } catch (err) { res = null; }
    window.postMessage({ __wgGuideRes: { id: m.id, res } }, location.origin);
  });
})();
