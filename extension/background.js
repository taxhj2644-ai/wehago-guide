// 웨일: manifest 의 sidebar_action 으로 사이드바에 들어감.
// 크롬 · 엣지: 브라우저 옆 칸(사이드 패널) 메뉴에서 '위하고 길잡이'를 고름.
// 0.4.6(2026-12-08): manifest 에서 "action" 을 뺌 — 웨일은 sidebar_action 과 action(browser_action)을 같이 두면
//   "Only one of 'browser_action', 'page_action', and 'app' can be specified." 로 확장을 아예 못 올림(사용자 화면에서 확인).
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
