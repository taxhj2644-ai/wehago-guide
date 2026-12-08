// 위하고 길잡이 — 화면 위에 안내를 그리는 본체(확장 화면 스크립트, isolated world).
// 약속: **표시만 한다.** 위하고 화면의 단추를 대신 누르지 않고, 값을 넣지 않고, 위하고에 요청을 보내지 않는다.
//       읽는 것은 화면의 글자·위치뿐이고 밖으로 보내지 않는다. 저장하는 것은 진행 상태·설정뿐(chrome.storage.local).
// 화면에서 칸·단추를 찾는 근거는 docs/화면지식.md. 안내 내용은 guides.js.
(() => {
  'use strict';
  if (window.top !== window || window.__wgGuide) return;
  window.__wgGuide = 1;
  const GUIDES = globalThis.WG_GUIDES || [], COURSE = globalThis.WG_COURSE || [], SCREENS = globalThis.WG_SCREENS || {};
  const TEST = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const st = chrome.storage.local;

  // ------------------------------------------------------------ 작은 도구
  const N = s => String(s == null ? '' : s).replace(/\s+/g, '');
  const vis = e => { if (!e || !e.isConnected) return false; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.display !== 'none'; };
  const R = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const DLG = '[role="dialog"],.dialog_content,.dialog_wrap,._isDialog';
  const tops = () => { const all = [...document.querySelectorAll(DLG)].filter(vis); return all.filter(d => !all.some(o => o !== d && o.contains(d))); };
  const inDlg = e => tops().some(d => d.contains(e));
  const arr = x => Array.isArray(x) ? x : [x];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ------------------------------------------------------------ 상태
  let S = { practiceName: '튜토리얼', fab: true };   // 설정
  let run = null;                                     // 진행 중인 안내 { guide, mode:'help'|'practice', i, t, stepT, manual, fin }
  let prog = {};                                      // 끝낸 안내 { guideId: 시각 }
  let C = ctx();
  const ev = { click: '', enter: '' };                // 이 단계에서 사람이 한 것(단계 열쇠)
  let coverAt = 0, noDlgAt = 0,sawFalse = '', advancing = '', scrolled = '', cardKey = '', cardPos = null, panelOpen = false, listOpen = false, minimized = false, query = '';

  function ctx() {
    const href = location.href;
    let site = /^smarta\./i.test(location.hostname) ? 'smarta' : 'portal';
    if (TEST) site = document.documentElement.getAttribute('data-wg-site') || site;
    const m = site === 'smarta' ? href.toUpperCase().match(/\/([A-Z]{4}\d{4})(?=[/?#&]|$)/) : null;
    const tm = (document.title || '').match(/^(.*)\((\d{4})\)\s*-\s*(.+)$/);   // '사원등록(2026) - 튜토리얼'
    return { site, code: m ? m[1] : '', screen: tm ? tm[1].trim() : '', year: tm ? tm[2] : '', company: tm ? tm[3].trim() : '' };
  }
  const isPractice = () => !!C.company && N(C.company).startsWith(N(S.practiceName));   // '튜토리얼 홍길동'처럼 사람마다 만든 연습 회사도 됨(2026-12-07 사용자 요청)
  const usable = () => !run || run.mode !== 'practice' || C.site === 'portal' || isPractice();
  const guideOf = id => GUIDES.find(g => g.id === id);
  const stepsOf = (g, mode) => g.steps.filter(s => !s.only || s.only === mode);
  const owns = s => arr(s.at || 'smarta').some(a => a === 'portal' ? C.site === 'portal' : a === 'smarta' ? C.site === 'smarta' : C.code === a);
  const placeName = s => { const a = arr(s.at || 'smarta')[0]; return a === 'portal' ? '위하고 첫 화면(회사 목록)' : a === 'smarta' ? '급여(Smart A) 창' : (SCREENS[a] || a) + ' 화면'; };

  // ------------------------------------------------------------ 페이지 쪽 도우미(표 위치)와 이야기
  let bseq = 0; const bwait = new Map(), gcache = {};
  window.addEventListener('message', e => { if (e.source !== window) return; const m = e.data && e.data.__wgGuideRes; if (!m) return; const f = bwait.get(m.id); if (f) { bwait.delete(m.id); f(m.res); } });
  const bridge = req => new Promise(res => { const id = ++bseq; bwait.set(id, res); window.postMessage({ __wgGuideReq: Object.assign({ id }, req) }, location.origin); setTimeout(() => { if (bwait.delete(id)) res(null); }, 900); });
  function askGrid(t, k) {
    const c = gcache[k]; if (c && c.busy) return;
    gcache[k] = Object.assign(c || {}, { busy: true });
    bridge({ op: 'cell', grid: t.grid, has: t.gridHas, col: t.col, row: t.row }).then(res => { gcache[k] = { res, t: Date.now(), busy: false }; });
  }

  // ------------------------------------------------------------ 화면에서 찾기 (모두 읽기만)
  function btnIn(root, text, loose, skipDlg) {
    const want = arr(text).map(N);
    return [...root.querySelectorAll('button,[role="button"]')].filter(b => vis(b) && (!skipDlg || !inDlg(b))).find(b => { const t = N(b.innerText); return want.some(w => w.startsWith('#') ? b.id === w.slice(1) : loose ? t.startsWith(w) : t === w); }) || null;
  }
  function headField(title) {   // 머리 칸: strong.item_title 옆 .fake_inputbox
    const e = [...document.querySelectorAll('strong.item_title,strong,th,label')].find(x => vis(x) && !inDlg(x) && N(x.innerText) === N(title)); if (!e) return null;
    let p = e, b = null; for (let i = 0; i < 5 && p && !b; i++) { p = p.parentElement; b = p && p.querySelector('.fake_inputbox'); }
    return b && vis(b) ? b : null;
  }
  function thField(root, label, n, k) {   // 표 모양 입력 화면: th(이름) 옆 td의 n번째 칸
    const th = [...root.querySelectorAll('th')].filter(x => vis(x) && N(x.innerText.replace(/참조항목|필수입력|필수/g, '')) === N(label))[k || 0]; if (!th) return null;
    const td = th.nextElementSibling; if (!td) return th; if (n === 'all') return td;   // 칸 여러 개를 한꺼번에 표시(전화번호 세 칸 등)
    const bs = [];   // 0.4.2: 칸이 옆 td로 나뉜 줄(일용직 주민번호: 내외 td + 번호 td)도 다음 th 전까지 이어서 셈
    for (let c = td; c && c.tagName !== 'TH'; c = c.nextElementSibling) bs.push(...[...c.querySelectorAll('.fake_inputbox,input:not([type=hidden])')].filter(vis));
    return bs[n || 0] || td;
  }
  function ymDivs() {   // 신고서 머리의 '2026 년 [월]' 칸들(급여계산기 wehago-tax.js와 같은 규칙)
    return [...document.querySelectorAll('button.WSC_LUXButton')].filter(b => vis(b) && !inDlg(b) && b.getBoundingClientRect().y < 260)
      .map(b => { const m = b.previousElementSibling; return m && m.tagName === 'DIV' && m.getAttribute('tabindex') === '0' ? m : null; }).filter(Boolean)
      .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
  }
  function findEl(t) {
    if (t.dlg != null) {
      const ds = tops().filter(d => t.dlg === true || N(d.innerText).includes(N(t.dlg))); const d = ds[ds.length - 1]; if (!d) return null;
      if (t.btn) return btnIn(d, t.btn, true);
      if (t.th) return thField(d, t.th, t.n, t.k);
      const c = d.querySelector('.dialog_content') || d, cr = c.getBoundingClientRect();
      if (cr.width > innerWidth * 0.9 && cr.height > innerHeight * 0.9) {   // 0.4.1: 화면 전체를 덮는 겉껍데기(확인 창 등)면 가운데 실제 창 상자를 짚음
        let best = null, ba = 0;
        for (const x of c.querySelectorAll('div')) { const r = x.getBoundingClientRect(), a = r.width * r.height; if (r.width > 200 && r.height > 80 && r.width < innerWidth * 0.9 && r.height < innerHeight * 0.9 && a > ba && vis(x)) { best = x; ba = a; } }
        if (best) return best;
      }
      return c;
    }
    if (t.row != null) {
      const name = t.row === '$practice' ? S.practiceName : t.row;
      const li = [...document.querySelectorAll('li')].find(x => { const n = x.querySelector('.company_name'); return n && vis(x) && (t.row === '$practice' ? N(n.innerText).startsWith(N(name)) : N(n.innerText) === N(name)); });
      return li ? (t.btn ? btnIn(li, t.btn) : li) : null;
    }
    if (t.btn) return btnIn(document, t.btn, false, true);
    if (t.field) return headField(t.field);
    if (t.th) return thField(document, t.th, t.n, t.k);
    if (t.ph) return [...document.querySelectorAll('input')].find(i => vis(i) && (i.placeholder || '').startsWith(t.ph)) || null;
    if (t.menu) { const a = document.querySelector('a.text_link#' + CSS.escape(t.menu)); return a && vis(a) ? a : null; }
    if (t.cat) { const a = document.querySelector('.left_menu #' + CSS.escape(t.cat)); return a && vis(a) ? (a.closest('li') || a) : null; }
    if (t.year) { const b = document.querySelector('button.ls_roundselect_btn'); return b && vis(b) ? b : null; }
    if (t.yearItem) { const y = t.yearItem === 'now' ? String(new Date().getFullYear()) : t.yearItem; return [...document.querySelectorAll('.LS_roundpop button.ls_space_btnlist')].find(b => vis(b) && N(b.innerText) === y) || null; }
    if (t.css) { const e = document.querySelector(t.css); return e && vis(e) ? e : null; }
    if (t.ym != null) return ymDivs()[t.ym] || null;
    if (t.text) { const w = N(t.text); const es = [...document.querySelectorAll('a,li,span,p,strong,th,td,label,h3,button')].filter(x => vis(x) && x.children.length <= 2 && N(x.innerText) === w); es.sort((a, b) => a.innerHTML.length - b.innerHTML.length); return es[0] || null; }
    return null;
  }
  function locate(t) {
    if (!t) return null;
    if (t.any) { for (const x of t.any) { const r = locate(x); if (r) return r; } return null; }
    if (t.grid || t.gridHas) {
      const k = JSON.stringify(t); askGrid(t, k); const c = gcache[k];
      if (c && c.res && Date.now() - c.t < 2000) { const b = (t.col && c.res.cell) || c.res.grid; return b ? { rect: b, rows: c.res.rows } : null; }
      const e = t.grid && document.getElementById(t.grid); return e && vis(e) ? { el: e, rect: R(e) } : null;
    }
    const e = findEl(t); return e ? { el: e, rect: R(e) } : null;
  }
  const boxText = b => b ? ((b.querySelector('.fakeinput') || b).innerText || b.value || '').replace(/리스트 열기|달력 열기/g, '').trim() : '';

  // ------------------------------------------------------------ 단계가 끝났는지 (읽기만)
  function cond(c, own, key, age) {
    if (!c) return false;
    if (c.all) return c.all.every(x => cond(x, own, key, age));
    if (c.any) return c.any.some(x => cond(x, own, key, age));
    if (c.screen) return usable() && arr(c.screen).includes(C.code);                      // 어느 탭이든 그 화면이 열렸으면
    if (c.site) return usable() && C.site === c.site;
    if (!own) return false;
    if (c.click) return ev.click === key;
    if (c.enter) return ev.enter === key;
    if (c.has) return !!locate(c.has);
    if (c.focus) { const l = locate(c.focus), a = document.activeElement; const w = x => x && x.closest && x.closest('.LS_saoinput,.item_component'); return !!(l && l.el && a && (l.el === a || (l.el.contains && l.el.contains(a)) || (w(l.el) && w(l.el) === w(a)))); }   // 고르기 칸은 보이는 칸과 숨은 입력칸이 따로 있음   // 0.4.1: 커서가 그 칸으로 옮겨 갔으면(앞 칸을 다 친 것)
    if (c.no) return age > 1200 && !locate(c.no);
    if (c.dlg) return tops().some(d => N(d.innerText).includes(N(c.dlg)));
    if (c.noDlg) { if (tops().length) { noDlgAt = 0; return false; } if (!noDlgAt) noDlgAt = Date.now(); return age > 4000 && Date.now() - noDlgAt > 2500; }   // 0.4.1: 창이 차례로 뜰 때 사이 틈에 넘어가지 않게, 창 없는 상태가 2.5초 이어져야 함   // 0.4.1: 화면을 연 뒤 알림 창이 늦게 뜰 때가 있어 4초 기다림
    if (c.yearIs) return !!C.year && C.year === (c.yearIs === 'now' ? String(new Date().getFullYear()) : String(c.yearIs));
    if (c.thText) { const root = c.thText.dlg ? tops().filter(d => N(d.innerText).includes(N(c.thText.dlg))).pop() : document; if (!root) return false; const t = boxText(thField(root, c.thText.th, c.thText.n)); return new RegExp(c.thText.re).test(t); }
    if (c.fieldText) { const t = boxText(headField(c.fieldText.field)); return new RegExp(c.fieldText.re).test(t); }
    if (c.rows) { const r = locate(c.rows); return !!r && (r.rows || 0) >= (c.rows.min || 1); }
    return false;
  }

  // ------------------------------------------------------------ 저장소
  let sideAt = 0, lastCmd = 0, lastView = '';
  const sideOpen = () => Date.now() - sideAt < 6000;
  function doCmd(c) {
    if (c.a === 'go') { if (run) go(Number(c.i), true); }
    else if (c.a === 'next') { if (run) go(run.i + 1, false); }
    else if (c.a === 'prev') { if (run) go(run.i - 1, true); }
    else if (c.a === 'stop') setRun(null);
    else if (c.a === 'here') { if (run) start(run.guide, run.mode); }
    else if (c.a === 'course') { const id = COURSE.find(x => !prog[x]); if (id) start(id, 'practice'); else setRun(null); }
    else if ((c.a === 'help' || c.a === 'practice') && c.id) start(c.id, c.a);
  }
  async function load() {
    const o = await st.get(['wgSettings', 'wgRun', 'wgProg']);
    S = Object.assign(S, o.wgSettings || {}); run = o.wgRun || null; prog = o.wgProg || {};
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.wgRun) { run = ch.wgRun.newValue || null; advancing = ''; }
    if (ch.wgSettings) S = Object.assign({ practiceName: '튜토리얼', fab: true }, ch.wgSettings.newValue || {});
    if (ch.wgProg) prog = ch.wgProg.newValue || {};
    if (ch.wgSide) sideAt = ch.wgSide.newValue || 0;
    if (ch.wgCmd && ch.wgCmd.newValue && ch.wgCmd.newValue.t !== lastCmd) { lastCmd = ch.wgCmd.newValue.t; if (document.visibilityState === 'visible' || !document.hasFocus || true) doCmd(ch.wgCmd.newValue); }
    tick(); if (panelOpen) renderPanel();
  });
  const setRun = r => r ? st.set({ wgRun: r }) : st.remove('wgRun');
  function start(id, mode) {
    const g = guideOf(id); if (!g) return;
    const steps = stepsOf(g, mode); let i = 0;
    if (mode === 'practice' && C.site === 'smarta' && !isPractice()) toast(`연습은 '${S.practiceName}' 회사에서만 표시됩니다. 위하고 첫 화면에서 '${S.practiceName}' 회사를 열어 주세요.`, 7000);
    else if (C.site === 'smarta') {   // 지금 화면에서 이어서
      let k = C.code ? steps.findIndex(s => arr(s.at || 'smarta').includes(C.code)) : -1;
      if (k < 0) k = steps.findIndex(s => arr(s.at || 'smarta').includes('smarta'));
      if (k > 0) i = k;
    }
    panelOpen = false; listOpen = false; minimized = false; renderPanel();
    setRun({ guide: id, mode, i, t: Date.now(), stepT: Date.now(), manual: false });
  }
  function go(i, manual) {
    if (!run) return; const g = guideOf(run.guide); if (!g) return setRun(null);
    const steps = stepsOf(g, run.mode);
    if (i >= steps.length) { const p = Object.assign({}, prog); p[run.guide] = Date.now(); st.set({ wgProg: p, wgRun: Object.assign({}, run, { fin: true, i: steps.length }) }); return; }
    setRun(Object.assign({}, run, { i: Math.max(0, i), stepT: Date.now(), manual: !!manual, fin: false }));
  }

  // ------------------------------------------------------------ 화면에 그리기 (닫힌 shadow DOM, 위하고 화면은 건드리지 않음)
  const host = document.createElement('div'); host.id = 'wg-guide-host';
  host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647';
  const root = host.attachShadow({ mode: TEST ? 'open' : 'closed' });   // 가짜 화면 점검(localhost)에서만 열어 둠
  root.innerHTML = `<style>
    :host{all:initial} *{box-sizing:border-box;font-family:"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo",sans-serif}
    .dim{position:fixed;background:rgba(15,23,42,.32);pointer-events:none;display:none}
    .ring{position:fixed;border:3px solid #f59e0b;border-radius:6px;pointer-events:none;display:none;box-shadow:0 0 0 4px rgba(245,158,11,.28);animation:pulse 1.4s ease-in-out infinite}
    @keyframes pulse{0%,100%{box-shadow:0 0 0 3px rgba(245,158,11,.35)}50%{box-shadow:0 0 0 9px rgba(245,158,11,.08)}}
    @media (prefers-reduced-motion:reduce){.ring{animation:none}}
    .no{position:fixed;border:2px dashed #dc2626;border-radius:6px;pointer-events:none;display:none}
    .no i{position:absolute;left:-2px;top:-19px;background:#dc2626;color:#fff;font:700 11px/17px "Malgun Gothic",sans-serif;padding:0 6px;border-radius:4px 4px 0 0;white-space:nowrap;font-style:normal}
    .card{position:fixed;width:330px;max-width:calc(100vw - 24px);background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.24);font-size:13px;line-height:1.55;display:none}
    .card .hd{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#0f766e;color:#fff;border-radius:11px 11px 0 0;cursor:move;user-select:none}
    .card .hd b{flex:1;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .card .hd span{font-size:11px;opacity:.9;white-space:nowrap}
    .card .hd button{all:unset;cursor:pointer;font-size:11px;padding:2px 7px;border-radius:5px;background:rgba(255,255,255,.18);color:#fff}
    .card .hd button:hover{background:rgba(255,255,255,.32)}
    .bd{padding:11px 13px 4px;max-height:52vh;overflow:auto}
    .tt{font-size:14.5px;font-weight:700;margin-bottom:5px}
    .tx{white-space:pre-wrap;word-break:keep-all}
    .tx b,.ex b,.wn b{background:#e2e8f0;border-radius:4px;padding:0 5px;font-weight:700;white-space:nowrap}
    .ex{margin:2px 0 9px;padding:8px 10px;background:#ecfdf5;border:2px solid #10b981;border-radius:9px}
    .ex .lb{font-size:12px;font-weight:700;color:#047857;margin-bottom:5px}
    .ex .sq{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
    .ex .v{font-family:Consolas,"D2Coding","Malgun Gothic",monospace;font-size:16px;font-weight:700;background:#fff;color:#0f172a;border:1.5px solid #059669;border-radius:6px;padding:1px 8px;letter-spacing:.5px}
    .ex .k{font-size:12px;font-weight:700;background:#334155;color:#fff;border-radius:5px;padding:2px 7px;box-shadow:0 2px 0 #0f172a}
    .ex .bt{font-size:12.5px;font-weight:700;color:#1d4ed8;background:#eff6ff;border:1px solid #93c5fd;border-radius:6px;padding:1px 7px}
    .ex .i{font-size:12.5px;color:#334155}
    .ex .ar{color:#059669;font-weight:700}
    .ex .nt{margin-top:6px;font-size:12px;color:#475569;white-space:pre-wrap;padding:0}

    .wn{margin-top:8px;padding:7px 9px;background:#fef2f2;border:1px solid #fecaca;border-radius:7px;white-space:pre-wrap}
    .wn::before{content:"주의  ";font-weight:700;color:#b91c1c}
    .stt{margin:8px 0 2px;font-size:11.5px;color:#64748b}
    .ft{display:flex;gap:6px;justify-content:flex-end;padding:8px 12px 11px}
    .ft button,.pn button.b{all:unset;cursor:pointer;padding:5px 13px;border-radius:7px;border:1px solid #cbd5e1;font-size:12.5px;background:#fff;color:#0f172a}
    .ft button:hover,.pn button.b:hover{background:#f1f5f9}
    .ft button.pri,.pn button.pri{background:#0f766e;border-color:#0f766e;color:#fff}
    .ft button.pri:hover,.pn button.pri:hover{background:#115e59}
    .ft button[disabled]{opacity:.4;cursor:default}
    .ls{padding:6px 8px 8px;max-height:46vh;overflow:auto}
    .ls div{padding:5px 8px;border-radius:6px;cursor:pointer;display:flex;gap:7px}
    .ls div:hover{background:#f1f5f9} .ls div.on{background:#ccfbf1;font-weight:700} .ls div.dn{color:#94a3b8}
    .ls div i{font-style:normal;min-width:18px;text-align:right;color:#64748b}
    /* 0.3.0 사이드바 */
    .card{top:0;bottom:0;right:0;left:auto;width:min(340px,46vw);max-width:none;border-radius:0;border:0;border-left:1px solid #cbd5e1;box-shadow:-6px 0 18px rgba(15,23,42,.14);flex-direction:column;overflow:hidden}
    .card.lf{left:0;right:auto;border-left:0;border-right:1px solid #cbd5e1;box-shadow:6px 0 18px rgba(15,23,42,.14)}
    .card.mn{bottom:auto}
    .card .hd{border-radius:0;cursor:default;flex:0 0 auto}
    .card .bd{max-height:none;flex:0 0 auto;padding-top:12px}
    .card .ft{flex:0 0 auto;border-bottom:1px solid #e2e8f0}
    .card .lsh{padding:8px 13px 2px;font-size:11.5px;font-weight:700;color:#0f766e;flex:0 0 auto}
    .card .ls{flex:1 1 auto;max-height:none;overflow:auto}
    .tag{position:fixed;background:#f59e0b;color:#fff;font-weight:700;font-size:12px;line-height:18px;border-radius:9px;padding:0 7px;pointer-events:none;display:none;box-shadow:0 1px 3px rgba(0,0,0,.3)}
    .live{margin:8px 0 2px;padding:6px 9px;border-radius:7px;font-size:12.5px;white-space:pre-wrap}
    .live.ok{background:#dcfce7;color:#166534} .live.bad{background:#fef3c7;color:#92400e;font-weight:700} .live.nf{background:#f1f5f9;color:#334155}
    .fab{all:unset;position:fixed;right:18px;bottom:70px;cursor:pointer;background:#0f766e;color:#fff;font:700 13px "Malgun Gothic",sans-serif;padding:9px 14px;border-radius:999px;box-shadow:0 6px 18px rgba(15,23,42,.3)}
    .fab:hover{background:#115e59} .fab.dot::after{content:"";position:absolute;right:2px;top:0;width:10px;height:10px;border-radius:50%;background:#f59e0b;border:2px solid #fff}
    .pn{position:fixed;right:18px;bottom:112px;width:360px;max-width:calc(100vw - 24px);max-height:min(74vh,640px);overflow:auto;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.24);font-size:13px;line-height:1.5;display:none}
    .pn .ph{position:sticky;top:0;display:flex;align-items:center;padding:10px 12px;background:#0f766e;color:#fff;font-weight:700;border-radius:11px 11px 0 0}
    .pn .ph span{flex:1} .pn .ph button{all:unset;cursor:pointer;padding:0 6px;font-size:15px}
    .pn .sec{padding:8px 12px 2px;font-size:11.5px;font-weight:700;color:#0f766e}
    .pn input{width:calc(100% - 24px);margin:10px 12px 2px;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;outline:none}
    .pn input:focus{border-color:#0f766e}
    .it{margin:5px 10px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:9px}
    .it .n{font-weight:700} .it .n small{font-weight:400;color:#059669;margin-left:6px}
    .it .s{color:#475569;font-size:12px;margin:2px 0 6px}
    .it .a{display:flex;gap:6px;flex-wrap:wrap}
    .box{margin:8px 10px;padding:9px 10px;border-radius:9px;background:#f0fdfa;border:1px solid #99f6e4}
    .nt{padding:8px 12px 12px;color:#64748b;font-size:11.5px}
    .nt a{color:#0f766e;cursor:pointer;text-decoration:underline}
    .toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:9px 16px;border-radius:9px;font-size:13px;max-width:80vw;display:none}
    @media (prefers-color-scheme:dark){.card,.pn{background:#1e293b;color:#e2e8f0;border-color:#475569}.tx b,.ex b,.wn b{background:#334155}.ex{background:#064e3b;border-color:#10b981}.ex .lb{color:#6ee7b7}.ex .v{background:#0f172a;color:#ecfdf5}.ex .i,.ex .nt{color:#cbd5e1}.ex .bt{background:#1e3a8a;color:#dbeafe;border-color:#3b82f6}.wn{background:#450a0a;border-color:#991b1b}.wn::before{color:#fca5a5}.ft button,.pn button.b{background:#1e293b;color:#e2e8f0;border-color:#475569}.ft button:hover,.pn button.b:hover,.ls div:hover{background:#334155}.ls div.on{background:#134e4a}.it{border-color:#334155}.it .s,.nt,.stt{color:#94a3b8}.box{background:#134e4a;border-color:#0f766e}.pn input{background:#0f172a;color:#e2e8f0;border-color:#475569}.pn .sec{color:#5eead4}}
  </style>
  <div class="dim"></div><div class="dim"></div><div class="dim"></div><div class="dim"></div><div class="ring"></div>
  <div class="no"><i></i></div><div class="no"><i></i></div><div class="no"><i></i></div><div class="no"><i></i></div>
  <div class="tag"></div><div class="card"></div><div class="pn"></div><button class="fab" type="button">길잡이</button><div class="toast"></div>`;
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  const dims = $$('.dim'), ring = $('.ring'), nos = $$('.no'), card = $('.card'), tag = $('.tag'), pn = $('.pn'), fab = $('.fab'), tst = $('.toast');
  const px = (e, x, y, w, h) => { e.style.left = x + 'px'; e.style.top = y + 'px'; if (w != null) { e.style.width = w + 'px'; e.style.height = h + 'px'; } };
  let toastT = 0;
  function toast(msg, ms) { tst.textContent = msg; tst.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { tst.style.display = 'none'; }, ms || 3500); }
  // '[조회]'는 단추 모양으로, 줄바꿈은 그대로
  const KEYS = /^(Enter|Tab|Shift\+Tab|F2|F3|F4|Esc|Space|↓|↑|←|→)$/;
  function fillDate(s) { const d = new Date(), p = n => String(n).padStart(2, '0'); return String(s).replace(/\{Y\}/g, d.getFullYear()).replace(/\{M\}/g, p(d.getMonth() + 1)).replace(/\{D\}/g, p(d.getDate())).replace(/\{L\}/g, p(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }   // {L}: 이번 달 말일
  function exBox(ex) {
    const box = el('div', 'ex'); box.appendChild(el('div', 'lb', '이렇게 치세요'));
    const [seq, ...notes] = fillDate(ex).split('\n');
    const sq = el('div', 'sq');
    seq.split(' → ').forEach((p, i) => {
      p = p.trim(); if (!p) return;
      if (i) sq.appendChild(el('span', 'ar', '→'));
      if (KEYS.test(p)) sq.appendChild(el('span', 'k', p));
      else if (/^\[[^\]]+\]$/.test(p)) sq.appendChild(el('span', 'bt', p.slice(1, -1)));
      else if (/^\(.*\)$/.test(p)) sq.appendChild(el('span', 'i', p.slice(1, -1)));
      else sq.appendChild(el('span', 'v', p));
    });
    box.appendChild(sq);
    if (notes.length) { const n = el('div', 'nt'); fmt(n, notes.join('\n')); box.appendChild(n); }
    return box;
  }
  function fmt(node, text) { node.textContent = ''; String(text || '').split(/(\[[^\]\n]{1,24}\])/).forEach(p => { if (/^\[[^\]]+\]$/.test(p)) node.appendChild(el('b', '', p.slice(1, -1))); else if (p) node.appendChild(document.createTextNode(p)); }); }

  function spot(rect, dim, label) {
    if (!rect) { ring.style.display = 'none'; tag.style.display = 'none'; dims.forEach(d => { d.style.display = 'none'; }); return; }
    const p = 4, x = rect.x - p, y = rect.y - p, w = rect.w + p * 2, h = rect.h + p * 2, W = innerWidth, H = innerHeight;
    ring.style.display = 'block'; px(ring, x - 3, y - 3, w, h);
    if (label) { tag.textContent = label; tag.style.display = 'block'; px(tag, Math.max(2, x - 6), Math.max(2, y - 20)); } else tag.style.display = 'none';
    const zs = dim ? [[0, 0, W, Math.max(0, y)], [0, y + h, W, Math.max(0, H - y - h)], [0, y, Math.max(0, x), h], [x + w, y, Math.max(0, W - x - w), h]] : [];
    dims.forEach((d, i) => { const z = zs[i]; if (!z) { d.style.display = 'none'; return; } d.style.display = 'block'; px(d, z[0], z[1], z[2], z[3]); });
  }
  function avoid(list) {
    nos.forEach((n, i) => {
      const a = list && list[i], r = a && locate(a.t || a);
      if (!r) { n.style.display = 'none'; return; }
      n.style.display = 'block'; px(n, r.rect.x - 4, r.rect.y - 4, r.rect.w + 4, r.rect.h + 4); n.firstChild.textContent = (a && a.label) || '누르지 마세요';
    });
  }
  function place(rect) {
    const W = innerWidth, sw = card.offsetWidth || Math.min(340, W * 0.46);
    card.style.left = ''; card.style.top = '';
    if (rect && rect.x + rect.w > W - sw - 8 && rect.x > sw + 8) card.classList.add('lf');
    else if (rect) card.classList.remove('lf');
    const off = card.classList.contains('lf') ? '' : (sw + 18) + 'px'; fab.style.right = off; pn.style.right = off;   // [길잡이] 단추 · 목록이 사이드바에 가리지 않게
    return;
    const cw = card.offsetWidth, ch = card.offsetHeight, H = innerHeight, m = 14;
    let x, y;
    if (cardPos && cardPos.key === cardKey) { x = cardPos.x; y = cardPos.y; }
    else if (!rect) { x = W - cw - 18; y = H - ch - 118; }
    else {
      const cx = rect.x + rect.w / 2 - cw / 2;
      if (rect.y + rect.h + m + ch <= H - 8) { x = cx; y = rect.y + rect.h + m; }
      else if (rect.y - m - ch >= 8) { x = cx; y = rect.y - m - ch; }
      else if (rect.x + rect.w + m + cw <= W - 8) { x = rect.x + rect.w + m; y = rect.y; }
      else if (rect.x - m - cw >= 8) { x = rect.x - m - cw; y = rect.y; }
      else { x = W - cw - 18; y = 12; }
    }
    px(card, Math.min(Math.max(8, x), Math.max(8, W - cw - 8)), Math.min(Math.max(8, y), Math.max(8, H - ch - 8)));
  }
  // 카드 내용은 단계가 바뀔 때만 다시 만든다(매번 만들면 단추가 안 눌림)
  function sendView(m) {
    if (document.visibilityState !== 'visible') return;
    const v = m ? { kind: m.kind, gtitle: m.gtitle, mode: m.mode, n: m.n, total: m.total, i: m.i, title: m.title, ex: m.ex ? fillDate(m.ex) : '', text: fillDate(m.text || ''), warn: m.warn || '', status: m.status || '', auto: !!m.auto, live: m.live || null, found: !!m.found, nextId: m.nextId || '', nextTitle: m.nextTitle || '', steps: m.steps ? m.steps.map(s => s.title) : null } : null;
    const j = JSON.stringify(v); if (j === lastView) return; lastView = j;
    st.set({ wgView: v ? Object.assign(v, { site: C.site, code: C.code, at: Date.now() }) : { idle: true, site: C.site, code: C.code, at: Date.now() } });
  }
  function showCard(m, rect) {
    sendView(m);
    if (m && sideOpen()) { card.style.display = 'none'; cardKey = ''; fab.style.right = ''; pn.style.right = ''; return; }
    if (!m) { card.style.display = 'none'; cardKey = ''; fab.style.right = ''; pn.style.right = ''; return; }
    const key = [m.kind, m.key, m.found, minimized, m.mode].join('|');
    if (key !== cardKey) {
      cardKey = key; card.textContent = '';
      const hd = el('div', 'hd'); hd.appendChild(el('b', '', (m.mode === 'practice' ? '연습 · ' : '') + m.gtitle));
      if (m.n) hd.appendChild(el('span', '', m.n + ' / ' + m.total));
      const mk = (t, a) => { const b = el('button', '', t); b.type = 'button'; b.dataset.a = a; return b; };
      if (m.kind !== 'fin') hd.appendChild(mk(minimized ? '펴기' : '접기', 'min'));
      hd.appendChild(mk('그만', 'stop')); card.appendChild(hd);
      if (!minimized) {
        const bd = el('div', 'bd'); bd.appendChild(el('div', 'tt', m.title));
        if (m.ex) bd.appendChild(exBox(m.ex));
        const tx = el('div', 'tx'); fmt(tx, fillDate(m.text)); bd.appendChild(tx);
        if (m.warn) { const w = el('div', 'wn'); fmt(w, m.warn); bd.appendChild(w); }
        bd.appendChild(el('div', 'live nf'));
        if (m.status) bd.appendChild(el('div', 'stt', m.status));
        card.appendChild(bd);
        const ft = el('div', 'ft');
        if (m.kind === 'step') { const p = mk('이전', 'prev'); if (m.i === 0) p.disabled = true; ft.appendChild(p); const nx = mk(m.i === m.total - 1 ? '다 했어요' : '다음', 'next'); if (!m.auto) nx.className = 'pri'; ft.appendChild(nx); }
        if (m.kind === 'else') ft.appendChild(mk('이 화면에서 다시 시작', 'here'));
        if (m.kind === 'fin') { if (m.nextId) { const b = mk('다음 과정: ' + m.nextTitle, 'course'); b.className = 'pri'; ft.appendChild(b); } ft.appendChild(mk('안내 닫기', 'stop')); }
        card.appendChild(ft);
        if (m.steps) {
          card.appendChild(el('div', 'lsh', '단계 (눌러서 옮겨 갈 수 있습니다)'));
          const ls = el('div', 'ls');
          m.steps.forEach((s, i) => { const d = el('div', i === m.i ? 'on' : i < m.i ? 'dn' : ''); d.dataset.go = i; d.appendChild(el('i', '', (i < m.i ? '✓' : (i + 1) + '.'))); d.appendChild(el('span', '', s.title)); ls.appendChild(d); });
          card.appendChild(ls);
          setTimeout(() => { const on = ls.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }, 0);
        }
      }
    }
    card.classList.toggle('mn', minimized);
    const lv = card.querySelector('.live'); if (lv) { const L = m.live; lv.style.display = L ? 'block' : 'none'; if (L) { lv.className = 'live ' + L.c; lv.textContent = L.t; } }
    card.style.display = 'flex'; place(rect);
  }

  function renderPanel() {
    pn.style.display = panelOpen ? 'block' : 'none'; if (!panelOpen) return;
    pn.textContent = '';
    const ph = el('div', 'ph'); ph.appendChild(el('span', '', '위하고 길잡이')); const x = el('button', '', '✕'); x.type = 'button'; x.dataset.a = 'close'; ph.appendChild(x); pn.appendChild(ph);
    const btn = (t, a, id, cls) => { const b = el('button', 'b ' + (cls || ''), t); b.type = 'button'; b.dataset.a = a; if (id) b.dataset.id = id; return b; };
    if (run && !run.fin) { const g = guideOf(run.guide); if (g) { const b = el('div', 'box'); b.appendChild(el('div', '', `진행 중: ${g.title} (${run.i + 1}/${stepsOf(g, run.mode).length})`)); const a = el('div', 'a'); a.style.cssText = 'display:flex;gap:6px;margin-top:6px'; a.appendChild(btn('이어서', 'close', '', 'pri')); a.appendChild(btn('그만하기', 'stop')); b.appendChild(a); pn.appendChild(b); } }
    const done = COURSE.filter(id => prog[id]).length, nextId = COURSE.find(id => !prog[id]);
    if (COURSE.length) { const b = el('div', 'box'); b.appendChild(el('div', '', `처음 배우기 — ${done} / ${COURSE.length} 과정 마침`)); const g = nextId && guideOf(nextId); if (g) { const a = el('div'); a.style.marginTop = '6px'; a.appendChild(btn('다음 과정 연습: ' + g.title, 'practice', g.id, 'pri')); b.appendChild(a); } const s = el('div', 's', `연습은 위하고 '${S.practiceName}' 회사에서만 켜집니다.`); s.style.cssText = 'font-size:11.5px;margin-top:6px;opacity:.8'; b.appendChild(s); pn.appendChild(b); }
    const inp = el('input'); inp.placeholder = '무엇을 하려고 하나요? (예: 퇴사, 급여, 마감)'; inp.value = query; inp.dataset.a = 'q'; pn.appendChild(inp);
    const q = N(query), match = g => !q || N(g.title + g.summary + (g.keys || '')).includes(q);
    const here = GUIDES.filter(g => C.code && g.steps.some(s => arr(s.at || '').includes(C.code)) && match(g));
    const item = g => { const d = el('div', 'it'); const n = el('div', 'n', g.title); if (prog[g.id]) n.appendChild(el('small', '', '연습 마침')); d.appendChild(n); d.appendChild(el('div', 's', g.summary)); const a = el('div', 'a'); a.appendChild(btn('도움받기', 'help', g.id, 'pri')); a.appendChild(btn('처음부터 연습', 'practice', g.id)); d.appendChild(a); return d; };
    if (here.length) { pn.appendChild(el('div', 'sec', '지금 이 화면에서')); here.forEach(g => pn.appendChild(item(g))); }
    const groups = []; GUIDES.filter(g => match(g) && !here.includes(g)).forEach(g => { let gr = groups.find(x => x.n === g.group); if (!gr) groups.push(gr = { n: g.group, l: [] }); gr.l.push(g); });
    groups.forEach(gr => { pn.appendChild(el('div', 'sec', gr.n)); gr.l.forEach(g => pn.appendChild(item(g))); });
    if (!here.length && !groups.length) pn.appendChild(el('div', 'nt', '맞는 안내가 없습니다. 다른 말로 찾아 보세요.'));
    const nt = el('div', 'nt'); nt.appendChild(document.createTextNode('길잡이는 표시만 합니다. 대신 누르거나 저장하지 않습니다.  '));
    const a1 = el('a', '', '단추 숨기기'); a1.dataset.a = 'hide'; nt.appendChild(a1); nt.appendChild(document.createTextNode(' · '));
    const a2 = el('a', '', '이 화면 구조 저장(개발용)'); a2.dataset.a = 'dump'; nt.appendChild(a2); pn.appendChild(nt);
  }

  // ------------------------------------------------------------ 사람이 누른 것 듣기 (우리 화면 안의 단추)
  root.addEventListener('click', e => {
    const t = e.target.closest ? e.target.closest('[data-a],[data-go]') : null; if (!t) return;
    if (t.dataset.go != null) { listOpen = false; go(Number(t.dataset.go), true); return; }
    const a = t.dataset.a;
    if (a === 'list') { listOpen = !listOpen; minimized = false; cardKey = ''; tick(); }
    else if (a === 'min') { minimized = !minimized; listOpen = false; cardKey = ''; tick(); }
    else if (a === 'stop') { setRun(null); }
    else if (a === 'prev') { if (run) go(run.i - 1, true); }
    else if (a === 'next') { if (run) go(run.i + 1, false); }
    else if (a === 'here') { if (run) start(run.guide, run.mode); }
    else if (a === 'course') { const id = COURSE.find(x => !prog[x]); if (id) start(id, 'practice'); else setRun(null); }
    else if (a === 'close') { panelOpen = false; renderPanel(); }
    else if (a === 'help' || a === 'practice') start(t.dataset.id, a);
    else if (a === 'hide') { st.set({ wgSettings: Object.assign({}, S, { fab: false }) }); panelOpen = false; renderPanel(); toast('길잡이 단추를 숨겼습니다. 브라우저 위쪽 확장 아이콘에서 다시 켤 수 있습니다.', 5000); }
    else if (a === 'dump') dump();
  });
  root.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.a === 'q') { query = e.target.value; const pos = e.target.selectionStart; renderPanel(); const i = pn.querySelector('input'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { } } } });
  root.addEventListener('keydown', e => e.stopPropagation());   // 우리 검색 칸에 치는 글자가 위하고 단축키로 가지 않게
  fab.addEventListener('click', () => { panelOpen = !panelOpen; renderPanel(); });
  // 카드 옮기기(머리 줄을 끌기)
  let drag = null;
  card.addEventListener('pointerdown', e => { return; const h = e.target.closest ? e.target.closest('.hd') : null; if (!h || e.target.closest('button')) return; const r = card.getBoundingClientRect(); drag = { dx: e.clientX - r.x, dy: e.clientY - r.y }; h.setPointerCapture(e.pointerId); });
  card.addEventListener('pointermove', e => { if (!drag) return; cardPos = { key: cardKey, x: e.clientX - drag.dx, y: e.clientY - drag.dy }; place(null); });
  card.addEventListener('pointerup', () => { drag = null; });

  // ------------------------------------------------------------ 사람이 위하고 화면에서 한 것 듣기 (듣기만, 막지 않음)
  let lastRect = null, lastKey = '';
  document.addEventListener('mousedown', e => {
    if (!e.isTrusted || !lastRect || !lastKey || e.composedPath().includes(host)) return;
    const r = lastRect, p = 6;
    if (e.clientX >= r.x - p && e.clientX <= r.x + r.w + p && e.clientY >= r.y - p && e.clientY <= r.y + r.h + p) ev.click = lastKey;
  }, true);
  document.addEventListener('keydown', e => { if (e.isTrusted && e.key === 'Enter' && lastKey && !e.composedPath().includes(host)) ev.enter = lastKey; }, true);

  // ------------------------------------------------------------ 한 박자(0.3초마다)
  function tick() {
    if (!host.isConnected) document.documentElement.appendChild(host);
    C = ctx();
    fab.style.display = (S.fab || run) ? 'block' : 'none'; fab.classList.toggle('dot', !!run && !run.fin);
    lastRect = null; lastKey = '';
    if (!run) { spot(null); avoid(null); showCard(null); return; }
    const g = guideOf(run.guide); if (!g) { setRun(null); return; }
    const steps = stepsOf(g, run.mode);
    if (run.fin) {
      spot(null); avoid(null);
      if (document.visibilityState !== 'visible') return showCard(null);
      const nextId = run.mode === 'practice' ? COURSE.find(x => !prog[x]) : null, ng = nextId && guideOf(nextId);
      return showCard({ kind: 'fin', key: run.t, gtitle: g.title, mode: run.mode, title: '끝까지 했습니다', text: g.outro || '수고하셨습니다. 필요할 때 [길잡이] 단추로 다시 부를 수 있습니다.', nextId, nextTitle: ng && ng.title });
    }
    const s = steps[run.i]; if (!s) { go(steps.length); return; }
    if (!usable()) { spot(null); avoid(null); showCard(null); return; }   // 연습 중: 다른 회사 창에서는 아무것도 그리지 않음
    const key = run.t + ':' + run.i, own = owns(s), age = Date.now() - (run.stepT || 0);
    const ok = s.done ? cond(s.done, own, key, age) : false;
    if (s.done && !ok) sawFalse = key;
    if (ok && (!run.manual || sawFalse === key) && advancing !== key) { advancing = key; go(run.i + 1, false); return; }
    const base = { key, gtitle: g.title, mode: run.mode, n: run.i + 1, total: steps.length, i: run.i, steps };
    if (!own && s.at === 'portal' && C.site === 'smarta' && usable() && advancing !== key) { advancing = key; go(run.i + 1, false); return; }   // 0.4.1: 이미 급여 창(연습 회사)에서 시작했으면 '첫 화면에서 회사 열기' 단계는 건너뜀
    if (!own) {
      spot(null); avoid(null);
      if (document.visibilityState !== 'visible') return showCard(null);
      return showCard(Object.assign(base, { kind: 'else', title: s.title, text: `이 단계는 ${placeName(s)}에서 합니다. 그 화면으로 가면 안내가 이어집니다.` }));
    }
    const tg = (run.mode === 'practice' && s.ptarget) || s.target, loc = tg ? locate(tg) : null;
    if (s.reopen && tg && tg.dlg && !loc && age > 2500 && !tops().some(d => N(d.innerText).includes(N(tg.dlg)))) {   // 0.4.1: 넣던 창이 닫혀 버렸으면(Esc · 취소) 그 창을 여는 단계로 되돌아감
      const back = steps.findIndex(x => x.title === s.reopen);
      if (back >= 0 && back < run.i && advancing !== key) { advancing = key; go(back, false); return; }
    }
    if (loc && loc.el && scrolled !== key) { scrolled = key; const r = loc.rect; if (r.y < 0 || r.y + r.h > innerHeight || r.x < 0 || r.x + r.w > innerWidth) { try { loc.el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { } } }
    let rect = loc ? loc.rect : null, covered = false;
    if (rect && loc.el && loc.el.nodeType === 1) {   // 0.4.1: 다른 창(알림 · 소식 창 등)이 그 칸을 가리고 있으면 테두리를 그 창 위에 그리지 않고 먼저 닫으라고 알림
      const hit = document.elementFromPoint(rect.x + rect.w / 2, rect.y + rect.h / 2);
      const dlgBlock = !tg.dlg && tops().length && !inDlg(loc.el);   // 알림 창이 떠 있는데 표시할 곳이 그 창 밖이면 먼저 창을 닫아야 함
      const cell = e => e && e.closest && e.closest('td,th');   // 0.4.12: 같은 표 칸 안(선택 단추 사이 빈 곳 등)을 짚었으면 가린 것이 아님 — 취득신고서 '취득월납부' 칸에서 잘못 '다른 창이 가리고 있습니다'가 떴음
      const sameCell = hit && cell(hit) && cell(hit) === cell(loc.el);
      if (dlgBlock || (hit && hit !== host && !sameCell && !loc.el.contains(hit) && !hit.contains(loc.el) && rect.x + rect.w / 2 < innerWidth - (card.offsetWidth || 0))) { if (!coverAt) coverAt = Date.now(); covered = Date.now() - coverAt > 700; } else coverAt = 0;
      if (covered) rect = null;
    } else if (rect && tg && !tg.dlg && tops().length && !(loc.el && loc.el.nodeType === 1 && inDlg(loc.el))) {   // 0.4.1: 표 칸(그리드)처럼 요소가 없는 표시도, 알림 창이 떠 있으면 먼저 닫으라고
      if (!coverAt) coverAt = Date.now(); covered = Date.now() - coverAt > 700; if (covered) rect = null;
    } else coverAt = 0;
    if (rect) { lastRect = rect; lastKey = key; } else if (!tg) lastKey = key;
    spot(rect, false, String(run.i + 1)); avoid(s.avoid);
    let live = null;
    if (loc && loc.el && (s.ex || s.done)) {   // 0.4.1: 보기만 하는 단계([다음]만 누르는 단계)에는 커서 안내를 띄우지 않음
      const t = loc.el, fieldish = x => !!x && x.nodeType === 1 && (x.matches('input,textarea,.fake_inputbox') || x.getAttribute('contenteditable') === 'true');
      const box = fieldish(t) ? t : (t.querySelector && !(tg && tg.dlg === true) && t.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),.fake_inputbox'));   // 0.4.1: 알림 창 전체를 짚을 때 · 체크칸은 '칠 칸'으로 보지 않음
      if (box) {
        const act = document.activeElement;
        const wrap = x => x && x.closest && x.closest('.LS_saoinput,.item_component');   // 0.4.1: 위하고 고르기 칸은 보이는 칸(fake)과 숨은 입력칸(real)이 따로 있음
        const same = act && (act === box || box.contains(act) || act.contains(box) || (wrap(box) && wrap(box) === wrap(act)) ||(!/^(INPUT|TEXTAREA)$/.test(box.tagName) && act.closest && box.closest && act.closest('td') && act.closest('td') === box.closest('td')));   // 0.4.1: 입력칸끼리는 td로 비교하지 않음(위하고 창은 큰 td 안에 칸이 여럿이라 다른 칸을 같은 칸으로 봄)
        const v = (box.tagName === 'INPUT' || box.tagName === 'TEXTAREA' ? box.value : boxText(box)).replace(/_/g, '').replace(/(\d{6}-?)\d{7}/, '$1*******').trim();
        const ph = box.placeholder || ((box.querySelector && box.querySelector('.placeholder')) || {}).textContent || '';
        if (fieldish(act) && !same && !host.contains(act) && age < 5000) live = { c: 'nf', t: '다음은 주황 테두리(' + (run.i + 1) + '번) 칸입니다. 그 칸을 눌러 주세요.' };   // 0.4.1: 막 넘어왔을 때는 부드럽게
        else if (fieldish(act) && !same && !host.contains(act)) live = { c: 'bad', t:'지금 커서는 다른 칸에 있습니다. 주황 테두리(' + (run.i + 1) + '번) 칸을 눌러 주세요.' };
        else if (v && v !== ph.trim() && !/^[-\s]*$/.test(v)) live = { c: ok ? 'ok' : 'nf', t: '지금 들어간 값: ' + v };
        else live = { c: 'nf', t: same ? '이 칸에 커서가 있습니다. 이제 치면 됩니다.' : '아직 비어 있습니다. 주황 테두리(' + (run.i + 1) + '번) 칸을 눌러 주세요.' };
      }
    }
    const status = covered ? '다른 창이 표시할 곳을 가리고 있습니다. 먼저 그 창을 닫아 주세요(보통 아래쪽 [닫기]나 오른쪽 위 ✕).' : tg && !rect ? (age > 2500 ? (s.miss || "표시할 곳이 아직 화면에 보이지 않습니다. 설명대로 해 보거나 아래 '다음'을 눌러 주세요.") : '화면에서 찾는 중…') : s.done ? '하고 나면 저절로 다음으로 넘어갑니다.' : "다 했으면 아래 '다음'을 눌러 주세요.";
    showCard(Object.assign(base, { kind: 'step', found: !!rect, title: s.title, text: (run.mode === 'practice' && s.ptext) || s.text, ex: run.mode === 'practice' ? s.ex : '', warn: s.warn, status, auto: !!s.done, live }), rect);
  }

  // ------------------------------------------------------------ 화면 구조 저장(개발용): 이름표·단추 글자·칸 위치·표의 열 이름만. 칸에 든 값은 넣지 않는다.
  async function dump() {
    const safe = s => !!s && s.length <= 30 && !/\d{6,}|\d{6}-\d/.test(s);
    const uniq = a => [...new Set(a)];
    const cls = e => (e.className && e.className.toString ? e.className.toString().trim().replace(/\s+/g, '.').slice(0, 60) : '');
    const box = e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
    const q = s => [...document.querySelectorAll(s)].filter(e => vis(e) && !host.contains(e));
    const data = {
      v: 1, at: new Date().toISOString(), site: C.site, code: C.code, screen: C.screen, year: C.year, path: location.hash.split('?')[0],
      itemTitles: uniq(q('strong.item_title').map(e => N(e.innerText)).filter(safe)),
      th: uniq(q('th').map(e => N(e.innerText.replace(/참조항목|필수입력/g, ''))).filter(safe)),
      buttons: q('button').map(b => ({ t: N(b.innerText).slice(0, 30), id: b.id || undefined, cls: cls(b), dlg: inDlg(b) || undefined, box: box(b) })).filter(b => (b.t ? safe(b.t) : !!b.id)),
      fields: q('.fake_inputbox,input,select,textarea').map(e => { const td = e.closest('td'), th = td && td.previousElementSibling; return { tag: e.tagName, id: e.id || undefined, cls: cls(e), ph: e.placeholder || undefined, th: th && th.tagName === 'TH' ? N(th.innerText.replace(/참조항목|필수입력/g, '')).slice(0, 30) : undefined, dlg: inDlg(e) || undefined, box: box(e) }; }),
      dialogs: tops().map(d => ({ cls: cls(d), buttons: [...d.querySelectorAll('button')].filter(vis).map(b => N(b.innerText)).filter(safe), th: [...d.querySelectorAll('th')].filter(vis).map(e => N(e.innerText)).filter(safe) })),
      menus: q('.left_menu li').map(e => N(e.innerText)).filter(safe),
      grids: await bridge({ op: 'grids' }),
    };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = `위하고화면_${C.code || C.site}_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('화면 구조를 내려받기 폴더에 저장했습니다. 칸에 든 값(이름·금액)은 들어 있지 않습니다.', 5000);
  }

  // ------------------------------------------------------------ 시작
  if (chrome.runtime && chrome.runtime.onMessage) chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m && m.wgGuide === 'open') { panelOpen = true; renderPanel(); reply({ ok: true }); } });
  let raf = 0; const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tick(); }); };   // 스크롤·크기 바뀜은 한 화면에 한 번만
  load().then(() => { document.documentElement.appendChild(host); tick(); setInterval(tick, 300); addEventListener('scroll', soon, true); addEventListener('resize', soon); addEventListener('hashchange', soon); });
})();
