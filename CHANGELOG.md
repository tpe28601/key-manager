# Changelog — Key Manager

## [Unreleased]

- 讓工具在 Hub 裡用自己的瀏覽器執行緒（回應加 `Origin-Agent-Cluster: ?1`）：別的工具忙碌時，這個工具和 Hub 不會跟著停住。
- 資料夾設定寫入失敗時會顯示錯誤。以前 Git 拒絕寫入（例如路徑裡有換行）時，畫面會當成已經存好。資料夾路徑有換行、Tab 等控制字元時，存檔前就會擋下。
- 建立 SSH 金鑰時，檢查檔名是否已使用只接受單純的檔名，不會再去查 SSH 資料夾以外的路徑。
- 程式內部出錯時，不再誤報成「參數不正確」。呼叫時少給或多給參數，才會回報參數錯誤。
- 收到格式不完整的請求（沒有標明長度、長度不正確或內容被截斷）時，回應後就關閉連線，不會讓同一條連線的下一個請求跟著出錯。

## v1.4.0 (2026-12-23)

介面改用 ui-kit 4.0.1，並修正程式檢查找到的 15 個問題。

**介面**

- 改成 5 個分頁：總覽、SSH 金鑰、GPG 金鑰、Git 設定、備份與還原。總覽有「需要注意」清單（快到期或已過期的 GPG 金鑰、找不到的設定檔與資料夾、includeIf 順序）與「環境」卡（實際使用的 Git、GPG、SSH 資料夾、設定檔與備份位置）。
- SSH 與 GPG 金鑰改成左邊清單、右邊細節，細節列出每把金鑰被哪些設定使用。
- 「全域 Git」與「資料夾設定」合成「Git 設定」一頁：上方是全域作者與簽章，下方是資料夾設定卡片，「檢查生效值」會標出每個欄位來自哪份資料夾設定。
- 「備份與還原」依類型分組（全域 .gitconfig、資料夾設定、Repo 設定、已刪除），點一份就能預覽內容。
- 對話框、確認視窗、選單與通知改用 ui-kit 4.0 元件，不再用瀏覽器的 confirm()。嵌在 Hub 時分頁與重新整理保留，只藏服務狀態、更新與深淺色。
- 移除 beta3.js、beta3/4/5.css、icons.js、web-embedded.css。

**修正**

- 「檢查生效值」比對資料夾時會看路徑邊界：`workspace` 不再被當成 `work` 底下的資料夾，worktree 的提醒不會再被蓋掉。
- 一次操作（儲存、刪除、修正順序、還原）只備份同一個檔案一次；每個設定檔第一次被改之前的原始檔會永久保留，不會被「留最近 20 份」洗掉。
- Git for Windows 不再寫死 `C:\Program Files\Git`：會找 Program Files、PATH 上的 git.exe、使用者安裝版與 Scoop，也可用 `KM_GIT_ROOT` 指定。找不到時訊息會說明找過哪些位置。
- 建立 GPG 金鑰等待 Pinentry 時不再鎖住其他讀取；GPG 金鑰清單快取 10 秒，建立或刪除後立即更新。
- 刪除 SSH 金鑰改成移到 SSH 資料夾裡的 `.km-deleted\<時間>\`，可在「備份與還原」還原或永久刪除；如果它在 SSH Agent 裡會一起移除。
- GPG 金鑰顯示到期狀態（30 天內到期、已過期、已撤銷）；不能把過期或撤銷的金鑰設成簽章金鑰。
- 建立 SSH 金鑰時自動建議不重複的檔名，並在送出前檢查檔名是否已被占用。
- 「開啟備份資料夾」在網頁模式也會開檔案總管。
- 資料夾設定檔、`core.sshCommand` 寫成 `~/...` 時，能正確讀到內容、判斷檔案是否存在，也會算進金鑰的使用位置。
- 桌面版啟動時不再先顯示範例資料，改成顯示「連線中」直到真資料讀到。
- 輕量版（沒有 cryptography）建立有密碼的 SSH 金鑰時，密碼不再出現在 ssh-keygen 的命令列上。這時固定使用 Git for Windows 附的 ssh-keygen；沒有安裝 Git 時會顯示錯誤，不會建立金鑰。
- 發版測試改讀 tool.json 的版本號；需要 Git for Windows 的測試在找不到時略過，不再變成錯誤。
- 「檢查生效值」的長路徑與 `core.sshCommand` 會自動換行，不再被對話框切掉。
- 由 Hub 啟動時，自動檢查更新不再回傳 403，瀏覽器主控台不再出現錯誤訊息。
- 單獨使用時的更新程式同步為目前的共用版本。

## v1.3.1 (2026-11-15)

- 獨立版更新儲存在啟動資料夾下的 `updates/`。搬移整個資料夾時會保留目前版本。
- 從 Hub 的工具資料夾直接啟動時，會使用同一份 Hub 更新目錄。

## v1.3.0 (2026-11-15)

- 新增獨立的「備份與還原」頁面。可備份單一 Repo 的本機 Git 設定，也可掃描資料夾以批次備份多個 Repo。還原前可預覽備份內容與目標檔案。
- 還原包含資料夾關聯的 Profile 備份時，會一併重建已刪除的 Profile 及其原有套用範圍。
- 更新「Git 設定（全域）」與「資料夾設定」的說明，交代全域預設值、Profile 的繼承方式，以及如何查詢實際生效值和來源。
- 調整 SSH 金鑰表格版面，修正從設定視窗開啟資料夾選擇器時的疊層問題，並改善深色與玻璃主題下原生下拉選單的文字對比。
- 獨立版的頂部版面比照 Build Runner，將工具資訊與分頁分成兩列。獨立網頁版會顯示本機服務 port 與連線狀態，嵌入版的分頁列套用 Hub 共用的液態玻璃樣式。

## v1.2.5 (2026-11-15)

- 品牌圖示改為與 Hub 一致的鑰匙，導覽、表單與通知跟隨共用主題。
- 設定視窗內的資料夾挑選器保留玻璃質感，加強後方表單的模糊。
- 獨立開啟使用石墨深淺色。嵌入時 Hub 配色不會寫入工具自己的主題設定。

## v1.2.4

- 提供適用於已備妥 Python 及相依套件的輕量 ZIP，可由 Dev-Toolbox Hub 0.4.3 安裝。

## v1.2.2 (2026-11-13)

- 「開啟備份資料夾」升級為「備份與還原…」：彈窗直接列出最近備份（每個檔案各保留 20 份、由新到舊），
  顯示建立時間、大小與還原目標（全域 `.gitconfig` 或某 Profile 設定檔）；點選任何備份可立即
  預覽內容，確認後一鍵還原；還原前會先把「目前檔案」自動備份一份，反悔可在同一清單還原回去
- 備份的原檔已不存在、或屬於外部 `includeIf` 設定檔時標示為「未知目標」，僅供預覽，
  仍可按「開啟資料夾」手動複製
- 「檢查實際生效值」彈窗版面調整：路徑輸入、瀏覽、檢查整合為同一列；檢查前不再為結果表格
  預留大片空白（緊湊寬度開啟，查出結果才展開成寬表格），每次開啟都會清掉上次的提示與結果

## v1.2.1 (2026-11-13)

- 「資料夾設定（Profiles）」從「Git 設定」頁獨立為側欄單獨一欄：新分頁「資料夾設定」
  承接 Profiles 清單與工具列；總覽的「資料夾設定」狀態卡改往新分頁；「Git 設定」頁
  保留 Identity 與 Signing 兩區塊
- 修正 Web 版彈窗內按「瀏覽…」後資料夾挑選層在彈窗背後、且整個畫面無法操作的問題：
  `showModal()` 的 `<dialog>` 繪於 top layer 並讓畫面其餘部分失效（inert），改為把
  挑選器掛入彈窗內（與 toast 相同的 top-layer 做法），挑選期間 Esc 只關挑選器不關彈窗

## v1.2.0 (2026-11-11)

- 新增「資料夾 Git 設定（Profiles）」：用全域 `includeIf.gitdir/i:` 依資料夾切換 user.name／user.email／
  signingkey／commit.gpgsign／tag.gpgSign／core.sshCommand；每個欄位可選「沿用全域」，SSH Key 可從清單選或貼自訂指令
- 所有 `.gitconfig` 讀寫一律透過 git 指令（`git config --global/--file/--get-regexp -z`），保留使用者註解與排版；
  寫入前自動備份全域檔與 Profile 檔到 `backups/`（保留 20 份，介面可一鍵開啟）
- 偵測並警示：Profile 設定被後寫的全域值蓋掉（提供「修正順序」一鍵把 includeIf 移到檔案最後）、
  巢狀資料夾重疊與優先序、資料夾不存在、Profile 檔遺失；手寫 `includeIf` 指向的外部設定檔會被辨識為
  「外部檔案」可直接編輯（刪除時只移 includeIf 行，不動檔案）；不支援的條件（如 `onbranch:`）唯讀呈現
- 新增「檢查實際生效值」：在指定資料夾跑 `git config --show-origin --show-scope --get`，列出六項設定的
  生效值、層級與來源檔案，並提示 worktree 的 `gitdir/i` 限制（主 repo 在 Profile 資料夾外的 worktree 不會套用）
- SSH／GPG 列表新增「使用位置」欄位（全域／資料夾 Profile／`~/.ssh/config` Host），刪除金鑰前確認對話框會列出全部引用位置
- 總覽新增「資料夾設定」狀態卡；SSH／GPG 頁、Git 頁與預覽模式（mock）同步支援

## v1.1.1 (2026-11-10)

- 導入 Dev-Toolbox 設計系統：Web 模式承載 `ui-kit.css`（`uiKitTarget` 指向 `src/key_manager/web/static`，
  由 Dev-Toolbox `Sync-UiKit.ps1` 同步），連結於 `app.css` 之前

## v1.1.0 (2026-11-10)

- 新增 Dev-Toolbox Web 模式（`web_server.py`，純標準函式庫 HTTP，僅綁 127.0.0.1、預設 port 8730）：
  `tool.json`、READY 行、`--parent-pid` 跟隨 Hub 結束、`--data-dir` 與
  `%LOCALAPPDATA%\DevToolbox\key-manager`（首次自動複製舊 `%LOCALAPPDATA%\KeyManager\settings.json`）、
  `GET /api/health`、`GET /api/info`、Host／Origin／`X-Toolbox-Request`／Content-Type 檢查與安全標頭
- 前端以 `web-adapter.js` 橋接既有 pywebview API（app.js／beta3.js 不改），並支援 Hub 傳入的
  `?theme=`／`?embedded=`（嵌入時隱藏工具自己的頂部列）
- 沒有 `cryptography` 環境時，產生 SSH Key 自動退回呼叫本機 `ssh-keygen`（桌面版行為不變）
- pywebview 桌面模式與 EXE 打包完全不受影響

## v1.0.2

- 版本與打包修正

## v1.0.1 / v1.0.0

- 初版：pywebview 桌面應用，SSH／GPG 金鑰與 Git 簽章管理
