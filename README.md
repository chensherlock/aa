# Model Atlas

使用 Bun（已測試 1.3.5）。首次使用執行 `bun install`，再執行 `bun dev`。伺服器會用預設瀏覽器開啟實際網址。預設使用 5173，若已占用，會由作業系統分配可用的連接埠。若想略過開啟瀏覽器，執行 `bun dev --no-open`。

儲存 `src/style.css` 時，開發頁會即時套用樣式並保留操作狀態。修改 `src` 內的 JS、HTML、SVG 或 `data/snapshot.json` 會自動重載整頁，請先另存需要保留的快照。修改 `scripts` 後請重啟開發伺服器。

## 匯出單檔 HTML

- 在開發頁按「匯出 HTML」，把目前載入的完整快照打包成 `Model-Atlas-YYYY-MM-DD.html`，日期採用快照的台北時間。包含剛更新或匯入的資料，重新開啟時預設為 2D。篩選條件和視角不會寫入。
- 執行 `bun run export`，從 data/snapshot.json 匯出 `dist/Model-Atlas-YYYY-MM-DD.html`。執行 `bun run build` 則保留固定檔名 `dist/index.html`。
- 執行 `bun run build "D:\Downloads\snapshot.json"`，可指定由「另存快照」匯出的 JSON。這不會覆寫專案的預設資料。

只要複製 dist/index.html 或瀏覽器下載的 HTML 就可以離線使用。專案根目錄的 index.html 是先前保留的單檔版，建置不會覆寫它。

## 資料與測試

執行 `bun run lint` 會用 Oxlint 檢查 `src` 和 `scripts` 下的 JavaScript。遇到警告或錯誤時，指令會回傳非零結束碼。

開發頁的「更新快照」使用本機 Chrome 讀取 Artificial Analysis 公開模型頁，需連網。原站若改版，讀取可能失敗。更新及匯入的快照只保留於目前分頁，請在重新整理前匯出。離線版可另存及匯入 JSON。

「更新快照」和 `bun run test` 需要本機安裝 Node.js 和 Chrome。這兩項功能使用 Node.js 執行 Playwright，避免 Bun 1.3.5 在 Windows 上啟動 Chrome 逾時。測試會在暫存副本驗證連接埠切換、CSS 即時更新、JS 自動重載、網頁匯出、命令列建置與離線操作。
