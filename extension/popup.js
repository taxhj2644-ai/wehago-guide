// 위하고 길잡이 — 확장 아이콘 창(설정). 위하고에는 아무것도 보내지 않음.
(async () => {
  const $ = id => document.getElementById(id), st = chrome.storage.local;
  const say = t => { $('msg').textContent = t; };
  const o = await st.get(['wgSettings']);
  const S = Object.assign({ practiceName: '튜토리얼', fab: true }, o.wgSettings || {});
  $('fab').checked = !!S.fab; $('pname').value = S.practiceName;
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  const save = async () => { S.fab = $('fab').checked; S.practiceName = $('pname').value.trim() || '튜토리얼'; await st.set({ wgSettings: S }); say('저장했습니다.'); };
  $('fab').addEventListener('change', save);
  $('save').addEventListener('click', save);
  $('reset').addEventListener('click', async () => { await st.remove(['wgProg', 'wgRun']); say('연습 기록을 지웠습니다.'); });
  $('open').addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.tabs.sendMessage(tab.id, { wgGuide: 'open' });
      window.close();
    } catch (e) { say('위하고 화면(탭)에서 눌러 주세요. 방금 설치했다면 위하고 탭을 새로 고친 뒤에.'); }
  });
})();
