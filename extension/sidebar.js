// 위하고 길잡이 사이드바(웨일 사이드바 · 크롬/엣지 옆 칸). 위하고 탭의 길잡이(engine.js)가 wgView 로 보내는 내용을 그리고, 누른 단추는 wgCmd 로 보낸다.
(() => {
  const st = chrome.storage.local, app = document.getElementById('app');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const fmt = (n, s) => { n.textContent = ''; String(s || '').split(/(\[[^\]\n]{1,24}\])/).forEach(p => { if (/^\[[^\]]+\]$/.test(p)) n.appendChild(el('b', '', p.slice(1, -1))); else if (p) n.appendChild(document.createTextNode(p)); }); };
  const KEYS = /^(Enter|Tab|Shift\+Tab|F2|F3|F4|Esc|Space|↓|↑|←|→)$/;
  const exBox = ex => { const b = el('div', 'ex'); b.appendChild(el('div', 'lb', '이렇게 치세요')); const [seq, ...nt] = ex.split('\n'); const sq = el('div', 'sq');
    seq.split(' → ').forEach((p, i) => { p = p.trim(); if (!p) return; if (i) sq.appendChild(el('span', 'ar', '→')); sq.appendChild(KEYS.test(p) ? el('span', 'k', p) : /^\[[^\]]+\]$/.test(p) ? el('span', 'bt', p.slice(1, -1)) : /^\(.*\)$/.test(p) ? el('span', 'i', p.slice(1, -1)) : el('span', 'v', p)); });
    b.appendChild(sq); if (nt.length) { const n = el('div', 'nt'); fmt(n, nt.join('\n')); b.appendChild(n); } return b; };
  const cmd = (a, x) => st.set({ wgCmd: Object.assign({ a, t: Date.now() }, x || {}) });
  const btn = (t, f, cls) => { const b = el('button', 'b ' + (cls || ''), t); b.type = 'button'; b.onclick = f; return b; };
  let view = null, prog = {}, query = '', lastKey = '';
  setInterval(() => st.set({ wgSide: Date.now() }), 2000); st.set({ wgSide: Date.now() });
  function list() {
    const G = globalThis.WG_GUIDES || [], C = globalThis.WG_COURSE || [];
    const box = el('div'); box.appendChild(el('div', 'hd')).appendChild(el('b', '', '위하고 길잡이'));
    const next = C.find(id => !prog[id]), ng = next && G.find(g => g.id === next);
    if (ng) { const d = el('div', 'it'); d.appendChild(el('div', 'n', '처음 배우기 — ' + C.filter(id => prog[id]).length + ' / ' + C.length)); const a = el('div', 'a'); a.appendChild(btn('다음 과정 연습: ' + ng.title, () => cmd('practice', { id: ng.id }), 'pri')); d.appendChild(a); box.appendChild(d); }
    const q = el('input', 'q'); q.placeholder = '무엇을 하려고 하나요? (예: 퇴사, 급여, 마감)'; q.value = query; q.oninput = () => { query = q.value; render(true); const i = document.querySelector('input.q'); i.focus(); i.setSelectionRange(query.length, query.length); }; box.appendChild(q);
    const N = s => String(s || '').replace(/\s+/g, ''), w = N(query); let grp = '';
    G.filter(g => !w || N(g.title + g.summary + (g.keys || '')).includes(w)).forEach(g => { if (g.group !== grp) { grp = g.group; box.appendChild(el('div', 'sec', grp)); } const d = el('div', 'it'); d.appendChild(el('div', 'n', g.title + (prog[g.id] ? '  ✓' : ''))); d.appendChild(el('div', 's', g.summary)); const a = el('div', 'a'); a.appendChild(btn('도움받기', () => cmd('help', { id: g.id }), 'pri')); a.appendChild(btn('처음부터 연습', () => cmd('practice', { id: g.id }))); d.appendChild(a); box.appendChild(d); });
    box.appendChild(el('div', 'note', '위하고 탭을 열어 두고 쓰세요. 길잡이는 표시만 합니다. 대신 누르거나 저장하지 않습니다.'));
    return box;
  }
  function step(v) {
    const box = el('div'); const hd = el('div', 'hd'); hd.appendChild(el('b', '', (v.mode === 'practice' ? '연습 · ' : '') + v.gtitle)); if (v.n) hd.appendChild(el('span', '', v.n + ' / ' + v.total)); const s = el('button', '', '그만'); s.onclick = () => cmd('stop'); hd.appendChild(s); box.appendChild(hd);
    const bd = el('div', 'bd'); bd.appendChild(el('div', 'tt', (v.n ? v.n + '. ' : '') + v.title));
    if (v.ex) bd.appendChild(exBox(v.ex));
    const tx = el('div', 'tx'); fmt(tx, v.text); bd.appendChild(tx);
    const lv = el('div', 'live'); lv.id = 'live'; bd.appendChild(lv);
    if (v.warn) { const w = el('div', 'wn'); fmt(w, v.warn); bd.appendChild(w); }
    if (v.status) bd.appendChild(el('div', 'stt', v.status));
    box.appendChild(bd);
    const ft = el('div', 'ft');
    if (v.kind === 'step') { const p = btn('이전', () => cmd('prev')); if (!v.i) p.disabled = true; ft.appendChild(p); ft.appendChild(btn(v.i === v.total - 1 ? '다 했어요' : '다음', () => cmd('next'), v.auto ? '' : 'pri')); }
    if (v.kind === 'else') ft.appendChild(btn('이 화면에서 다시 시작', () => cmd('here')));
    if (v.kind === 'fin') { if (v.nextId) ft.appendChild(btn('다음 과정: ' + v.nextTitle, () => cmd('course'), 'pri')); ft.appendChild(btn('안내 닫기', () => cmd('stop'))); }
    box.appendChild(ft);
    if (v.steps) { box.appendChild(el('div', 'lsh', '단계 (눌러서 옮겨 갈 수 있습니다)')); const ls = el('div', 'ls'); v.steps.forEach((t, i) => { const d = el('div', i === v.i ? 'on' : i < v.i ? 'dn' : ''); d.appendChild(el('i', '', i < v.i ? '✓' : (i + 1) + '.')); d.appendChild(el('span', '', t)); d.onclick = () => cmd('go', { i }); ls.appendChild(d); }); box.appendChild(ls); setTimeout(() => { const on = ls.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }, 0); }
    return box;
  }
  function live() { const lv = document.getElementById('live'); if (!lv) return; const L = view && view.live; lv.style.display = L ? 'block' : 'none'; if (L) { lv.className = 'live ' + L.c; lv.textContent = L.t; } }
  function render(force) {
    const v = view && !view.idle && view.kind ? view : null;
    const key = v ? [v.kind, v.gtitle, v.i, v.title, v.status, v.found].join('|') : 'list|' + JSON.stringify(prog);
    if (force || key !== lastKey) { lastKey = key; app.textContent = ''; app.appendChild(v ? step(v) : list()); }
    live();
  }
  st.get(['wgView', 'wgProg']).then(o => { view = o.wgView || null; prog = o.wgProg || {}; render(true); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area !== 'local') return; if (ch.wgView) view = ch.wgView.newValue || null; if (ch.wgProg) prog = ch.wgProg.newValue || {}; if (ch.wgView || ch.wgProg) render(false); });
})();
