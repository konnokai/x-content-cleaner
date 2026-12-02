# AGENTS.md

Chrome MV3 擴充功能，只做一件事：隱藏 x.com 時間軸的廣告貼文，popup 顯示開關和統計。沒有 build、沒有依賴、沒有測試框架。

## 驗證方式

沒有 `npm test` 這種東西，唯一能自動跑的是：

```
node --check content.js
node -e "require('./manifest.json')"
```

要看到實際效果，用 chrome-devtools MCP 的 `evaluate_script` 直接跑檔案：`sourcePath` 指到 `content.js`、`format: "script"`，不用把內容複製進 prompt。

content script 會讀 `chrome.storage`，直接注入前要先用 `evaluate_script` 補 stub，不然一啟動就爆：

```js
window.chrome.storage = {
  local: { get: (d) => Promise.resolve({ ...d, enabled: true, hiddenTotal: 0 }), set: () => {} },
  onChanged: { addListener: () => {} },
};
window.chrome.runtime.onMessage = { addListener: () => {} };
```

`hide.css` 不會跟著載入，做視覺確認要另外插 `<style>article[data-xcc-hidden]{display:none!important}</style>`。

popup 也能當普通網頁驗版面：複製 `popup.html` 到暫存資料夾，在載入 `popup.js` 前塞 `chrome.storage`、`chrome.tabs`、`chrome.runtime` 的 mock，用 `file://` 開再截圖。真正的 API 只有擴充功能環境有。

真廣告是限量的，等它出現可能要捲幾千 px。驗判定邏輯直接造節點比較快：塞一個 `<article>` 進 body，等兩個 `requestAnimationFrame`，看有沒有被加上 `data-xcc-hidden`。

已經裝了擴充功能的頁面上再注入一次，會有兩個 observer，舊規則也還在跑，測試結果會混在一起。要單獨驗 `adReason()`，就同步呼叫它，不要靠 observer 的副作用。

改完檔案，已開啟的分頁不會換成新版本：要先在 `chrome://extensions` 重新載入擴充功能，再重新整理 X。

## X DOM 的坑

2026-12 的新版 Tailwind 介面，`data-testid` 幾乎被拿光，class 是 atomic utility class。**不要把 class 當選擇器**：`text-subtext2` 同時用在「翻譯自英文」和貼文文字，`@container/post` 是容器查詢用的。

廣告目前有三種標記，判定寫在 `content.js` 的 `adReason()`：

| 標記 | 位置 | 判定 |
| --- | --- | --- |
| 火箭圖示 + `推廣` | 貼文最上方 | `svg[data-icon="icon-rocket"]` |
| `廣告` | 作者名稱右側 | 文字完全相符 |
| `來自 xxx 的廣告` | 貼文底部 | 中間必須是網域，例如 `coloso.global` |

前兩種限制在貼文頂部 90px 內，而且元素本身不能在 `[dir="auto"]` 裡：顯示名稱和內文都包在 `dir="auto"`，不排除的話名字叫 `Ad` 的人、內文只有「廣告」的貼文都會被收掉。第三種不比位置，靠網域格式擋掉一般貼文。

貼文是 `<article>`，外層 `<li>` 由虛擬列表用 `transform: translateY()` 絕對定位。隱藏 `article`，**不要隱藏 `li`**：X 量到列高變 0 會自己重算位移，下一則會補上來，不會留空白。

只藏 `article` 不夠：X 量的是它外面那圈有 12px padding 的 `div`，會留 25px 空白。`hide.css` 把外層收成 **1px**，不能收成 0：虛擬列表量到 0 會當成「還沒量到」，改用估計高度，反而留出一整則的空白（實測 767px）。

廣告標籤跟著介面語言變。換語言後失效，把字串補進 `LABELS`；火箭圖示那條不吃文字，換語言仍有效。

## 設計約束

- 不引入 bundler、依賴或檔案拆分。判定全在 `content.js`，popup 只有 HTML、CSS 和一支 JS。
- 判定和隱藏分開：JS 只負責加 `data-xcc-hidden`，樣式只寫在 `hide.css`。
- `run_at: document_start` 是刻意的：越早開始監看，廣告越沒機會先畫出來被看到。
- `README.md` 是給使用者的安裝與判定說明，行為改了要一起改。

## popup 與資料

- `chrome.storage.local` 兩個 key：`enabled`（預設 `true`）、`hiddenTotal`（累計隱藏次數）。
- 本頁數字是 popup 對 content script 發 `xcc:stats` 訊息拿的；分頁沒有 content script 就保持 `—`。
- 開關只寫 storage，content script 的 `storage.onChanged` 自己停 / 開，popup 不直接碰頁面。
- 版面照 x.com 的深色／淺色主題，色票寫在 `popup.css` 的變數裡。

## 已知限制

- 貼文節點若被 X 回收重用，舊的 `data-xcc-hidden` 不會清掉，要重新整理頁面才恢復（`content.js` 有 `shortcut:` 註解）。
- 累計次數算的是「隱藏事件」：關掉開關再打開，同一批廣告會再算一次。
- 只處理時間軸 `<article>`。側欄推薦帳號、趨勢、通知頁的廣告都沒碰。
- 只在 x.com 與 twitter.com 生效，`manifest.json` 的 `matches` 沒放其他網域。
