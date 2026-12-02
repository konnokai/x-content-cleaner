const $ = (id) => document.getElementById(id);

$('version').textContent = 'v' + chrome.runtime.getManifest().version;

chrome.storage.local.get({ enabled: true, hiddenTotal: 0 }).then(({ enabled, hiddenTotal }) => {
  $('enabled').checked = enabled;
  $('total').textContent = hiddenTotal;
});

// 內容腳本只存在於 X 的分頁，其他頁面就讓「本頁」停在 —
chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'xcc:stats' }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    $('session').textContent = res.session;
  });
});

$('enabled').addEventListener('change', (e) => {
  chrome.storage.local.set({ enabled: e.target.checked });
});
