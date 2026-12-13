# Model Atlas

使用 Node.js 22 和 npm。首次使用執行 `npm install`，再執行 `npm run dev`。伺服器啟動後會自動用預設瀏覽器開啟實際網址。預設使用 5173，若已占用，會由作業系統隨機分配可用的連接埠。若想略過開啟瀏覽器，執行 `npm run dev -- --no-open`。修改 src 內的檔案後，重新整理頁面即可查看變更。

## 匯出單檔 HTML

- 在開發頁按「匯出 HTML」，把目前載入的完整快照打包成 `Model-Atlas-YYYY-MM-DD.html`，日期採用快照的台北時間。包含剛更新或匯入的資料，重新開啟時預設為 2D。篩選條件和視角不會寫入。
- 執行 `npm run export`，從 data/snapshot.json 匯出 `dist/Model-Atlas-YYYY-MM-DD.html`。執行 `npm run build` 則保留固定檔名 `dist/index.html`。
- 執行 `npm run build -- "D:\Downloads\snapshot.json"`，可指定由「另存快照」匯出的 JSON。這不會覆寫專案的預設資料。

只要複製 dist/index.html 或瀏覽器下載的 HTML 就可以離線使用。專案根目錄的 index.html 是先前保留的單檔版，建置不會覆寫它。

## 資料與測試

開發頁的「更新快照」使用本機 Chrome 讀取 Artificial Analysis 公開模型頁，需連網。原站若改版，讀取可能失敗。更新及匯入的快照只保留於目前分頁，請在重新整理前匯出。離線版可另存及匯入 JSON。

`npm test` 需要 Chrome，會暫時占用一個本機連接埠並驗證自動切換，檢查網頁匯出、命令列建置與離線操作。
