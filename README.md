# Key Manager

在 Windows 上管理 SSH 和 GPG 金鑰，並設定 Git 的作者和簽章。

[文件](https://tpe28601.github.io/Dev-Toolbox/key-manager) · [下載最新版](https://github.com/tpe28601/key-manager/releases/latest) · [CHANGELOG](CHANGELOG.md)

![Key Manager 主畫面](https://tpe28601.github.io/Dev-Toolbox/shots/key-manager/overview-1.png)

## 功能

- 建立、列出、匯出公鑰和刪除 SSH、GPG 金鑰，並顯示每把金鑰用在哪裡。
- 管理 SSH Agent。
- 設定 commit 作者，以及 commit 和 tag 的自動簽章。
- 讓不同資料夾底下的 Repo 使用不同的作者和金鑰，並檢查實際生效的值。
- 改設定前自動備份，也能手動備份 Repo 的 Git 設定；刪除的 SSH 金鑰可以還原。

不會顯示或匯出私鑰。Passphrase 由 Git for Windows 和 GnuPG 的原生視窗處理。

## 需求

- Windows 10 或 11。
- Git for Windows。不在預設位置時會從 PATH 和使用者安裝位置找，也可用 `KM_GIT_ROOT` 指定。
- 桌面版需要 Microsoft Edge WebView2 Runtime。
- 從原始碼執行需要 Python 3.11 以上。

## 安裝與更新

- **透過 [Dev-Toolbox Hub](https://github.com/tpe28601/Dev-Toolbox)**：在「管理工具」安裝，更新也由 Hub 管理。
- **單獨使用**：到 [Releases](https://github.com/tpe28601/key-manager/releases/latest) 下載 `KeyManager.exe` 直接執行，或下載 ZIP，解壓後執行 `run_windows.bat`。有新版時會出現下載圖示。

## 快速開始

1. 開啟 Key Manager，到「SSH 金鑰」按「建立 SSH 金鑰」，再複製公鑰。
2. 到「Git 設定」，在「全域作者」填名稱和 Email，按「儲存」。
3. 需要簽章時，到「GPG 金鑰」建立金鑰，再回到「Git 設定」的「全域簽章」選它，打開自動簽章並按「套用」。

網頁版（預設 port 8730）：

```powershell
python web_server.py --open-browser
```

## 文件

- [常用操作](https://tpe28601.github.io/Dev-Toolbox/key-manager#常用操作)、[安全設計](https://tpe28601.github.io/Dev-Toolbox/key-manager#安全設計)、[疑難排解](https://tpe28601.github.io/Dev-Toolbox/key-manager#疑難排解)
- [從原始碼執行和建置 EXE](https://tpe28601.github.io/Dev-Toolbox/key-manager#開發)
- 開發參考：[資料夾設定規格](docs/SPEC-1.2-profiles.md)

## 資料存放位置

網頁版在 `%LOCALAPPDATA%\DevToolbox\key-manager\`，桌面版在 `%LOCALAPPDATA%\KeyManager\`。金鑰留在原本的 SSH 和 GnuPG 資料夾。網頁版可以用環境變數 `DEVTOOLBOX_DATA` 或 `--data-dir` 換位置。

## 開發與測試

```powershell
pip install -e ".[dev]"
pytest -q
```

## 授權

[MIT](LICENSE)，作者 Mike Lin。第三方套件見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
