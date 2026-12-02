// X 的廣告貼文沒有 data-testid，也沒有固定 class，只能從外觀判定，目前看到三種標記：
// 1. 付費推廣（Boost）：最上方一條「推廣」列，左邊是火箭圖示
// 2. 一般廣告：作者名稱右側的「廣告」字樣（以上兩種都位在貼文最上面 90px 內）
// 3. 有連結卡片的廣告：貼文底部一行「來自 xxx 的廣告」
(() => {
  // X 的廣告標籤會跟著介面語言變，遇到沒列到的語言就補在這裡
  const LABELS = new Set([
    '廣告', '广告', '推廣', '推广', 'Ad', 'Advertised', 'Promoted',
    'プロモーション', '広告', '광고', 'Anzeige', 'Gesponsert', 'Werbung',
    'Sponsorisé', 'Promotion', 'Promocionado', 'Anuncio', 'Patrocinado',
    'Promosso', 'Sponsorizzato', 'Promovido', 'Реклама', 'Sponsorlu',
    'Reklama', 'Iklan', 'โฆษณา', 'Quảng cáo', 'Sponsrad', 'Advertentie',
    'Sponsorowane', 'Hirdetés', 'Propagováno', 'Mainos', 'Annonse',
    'Promovat', 'Προωθημένο', 'إعلان', 'مُموَّل',
  ]);
  const DISCLOSURE = /^(?:來自|来自) [\w-]+(?:\.[\w-]+)+ 的(?:廣告|广告)$|^Ad from [\w-]+(?:\.[\w-]+)+$/;
  const HEADER_ZONE = 90;
  const ATTR = 'data-xcc-hidden';
  const store = chrome.storage.local;
  let enabled = true;
  let total = 0;
  let sessionCount = 0;
  let observer;

  const adReason = (article) => {
    // 版面量測很貴，等真的要比對位置才算；大部分貼文一次都讀不到
    let top;
    const inHeader = (el) =>
      el.getBoundingClientRect().top - (top ??= article.getBoundingClientRect().top) < HEADER_ZONE;

    const rocket = article.querySelector('svg[data-icon="icon-rocket"]');
    if (rocket && inHeader(rocket)) return 'boost';

    for (const el of article.querySelectorAll('span, a, div')) {
      if (el.childElementCount) continue;
      const text = el.textContent.trim();
      // 顯示名稱和內文都在 dir="auto" 的區塊裡，排除才不會把名字叫「廣告」或 Ad 的人一起收掉
      if (LABELS.has(text) && inHeader(el) && !el.closest('[dir="auto"]')) return text;
      if (DISCLOSURE.test(text)) return 'disclosure';
    }
    return null;
  };

  // 先收集再隱藏：隱藏後 X 的虛擬列表會重算列高，邊掃邊改樣式會讓每個量測都觸發一次重排
  const scan = (roots) => {
    if (!enabled) return;
    const ads = [];
    const seen = new Set();
    for (const root of roots) {
      if (!root || !root.isConnected) continue;
      const articles = root.matches?.('article') ? [root] : root.querySelectorAll('article');
      for (const article of articles) {
        if (seen.has(article) || article.hasAttribute(ATTR)) continue;
        seen.add(article);
        const reason = adReason(article);
        if (reason) ads.push([article, reason]);
      }
    }
    for (const [article, reason] of ads) article.setAttribute(ATTR, reason);
    if (ads.length) {
      sessionCount += ads.length;
      total += ads.length;
      store.set({ hiddenTotal: total });
    }
  };

  const rootsOf = (records) => {
    const roots = new Set();
    for (const record of records) {
      const article = record.target.closest('article');
      if (article) roots.add(article);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        roots.add(node.closest('article') ?? node);
      }
    }
    return [...roots];
  };

  const start = () => {
    if (observer) return;
    // shortcut: X 若日後重用貼文節點，舊的 data-xcc-hidden 不會被清掉，要重新整理頁面才會重判
    observer = new MutationObserver((records) => scan(rootsOf(records)));
    observer.observe(document.documentElement, { childList: true, subtree: true });
    scan([document]);
  };

  const stop = () => {
    observer?.disconnect();
    observer = undefined;
    for (const el of document.querySelectorAll(`article[${ATTR}]`)) el.removeAttribute(ATTR);
    sessionCount = 0;
  };

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'xcc:stats') sendResponse({ session: sessionCount, enabled });
  });

  // popup 切換開關時不用重載頁面，這裡直接接手
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.enabled) return;
    enabled = changes.enabled.newValue;
    if (enabled) start(); else stop();
  });

  store.get({ enabled: true, hiddenTotal: 0 }).then((saved) => {
    enabled = saved.enabled;
    total = saved.hiddenTotal;
    if (enabled) start();
  });
})();
