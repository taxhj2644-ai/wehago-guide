// 크롬 · 엣지: 확장 아이콘을 누르면 옆 칸(사이드바)이 열림. 웨일은 manifest 의 sidebar_action 으로 왼쪽 사이드바에 들어감.
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
