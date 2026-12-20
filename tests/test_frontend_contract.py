"""Frontend contract for the 1.4.0 ui-kit 4.0.1 interface (one app.js + app.css)."""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "src" / "key_manager" / "web" / "static"
HTML = (WEB / "index.html").read_text(encoding="utf-8")
JS = (WEB / "app.js").read_text(encoding="utf-8")
CSS = (WEB / "app.css").read_text(encoding="utf-8")


def _dialog(dialog_id: str) -> str:
    start = HTML.index(f'id="{dialog_id}"')
    return HTML[start:HTML.index("</dialog>", start)]


def test_five_tabs_and_no_emoji():
    for tab, page in (("v-home", "dashboard"), ("v-ssh", "ssh"), ("v-gpg", "gpg"), ("v-git", "git"), ("v-bak", "backups")):
        assert f'data-tab="{tab}" data-page="{page}"' in HTML
        assert f'id="{tab}"' in HTML
    assert 'data-page="profiles"' not in HTML  # merged into Git 設定 (Q2)
    assert not re.search(r"[\U0001F300-\U0001FAFF]", HTML + JS)


def test_only_ui_kit_4_assets_are_loaded():
    for old in ("beta3", "beta4", "beta5", '"icons.js"', "web-embedded"):
        assert old not in HTML
    scripts = re.findall(r'<script src="([^"]+)"', HTML)
    assert scripts == ["tb-theme.js", "tb-icons.js", "tb-kit.js", "tb-dirpicker.js", "app.js", "tb-standalone-update.js"]
    assert 'href="ui-kit.css"' in HTML and 'href="app.css"' in HTML
    for name in ("app.js", "app.css", "tb-kit.js", "web-adapter.js"):
        assert (WEB / name).is_file()
    for name in ("beta3.js", "beta3.css", "beta4.css", "beta5.css", "icons.js", "web-embedded.css"):
        assert not (WEB / name).exists()


def test_server_serves_new_assets_and_injects_adapter_first():
    server = (ROOT / "src" / "key_manager" / "web" / "server.py").read_text(encoding="utf-8")
    assert '"/tb-kit.js"' in server
    assert '"/beta3.js"' not in server and '"/icons.js"' not in server
    assert "INDEX_MARKER = '<script src=\"tb-icons.js\">'" in server
    assert '<script src="tb-icons.js">' in HTML


def test_dialogs_use_4_0_structure_without_forms():
    for dialog_id in ("ssh-dialog", "gpg-dialog", "agent-dialog", "profile-dialog", "check-dialog", "repo-dialog"):
        body = _dialog(dialog_id)
        assert "tb-dialog__head" in body and "tb-dialog__content" in body
        assert "<form" not in body
    assert "window.confirm" not in JS and "alert(" not in JS
    assert JS.count("window.tbConfirm(") >= 6
    assert 'id="ssh-cancel" data-tb-close' in _dialog("ssh-dialog")


def test_gpg_passphrase_stays_in_pinentry():
    gpg = _dialog("gpg-dialog")
    assert "passphrase" not in gpg and "Pinentry" in gpg
    assert 'id="gpgWait"' in gpg
    assert '<option value="rsa4096" selected>RSA 4096</option>' in gpg


def test_desktop_waits_for_bridge_without_mock_data():
    assert "pywebviewready" in JS
    assert "loadMockData" not in JS and "mock" not in JS.lower()
    assert "15000" in JS  # connection timeout message instead of fake keys


def test_theme_persistence_and_embedded_controls():
    assert "set_theme" in JS and "get_theme" in JS
    for control in ("standalone-update", "server-status", "modeBtn"):
        tag = HTML[HTML.rindex("<", 0, HTML.index(f'id="{control}"')):HTML.index(">", HTML.index(f'id="{control}"'))]
        assert "tb-hide-embedded" in tag, control
    refresh = HTML[HTML.rindex("<", 0, HTML.index('id="refreshBtn"')):HTML.index(">", HTML.index('id="refreshBtn"'))]
    assert "tb-hide-embedded" not in refresh  # item 9: refresh stays visible in the Hub


def test_ssh_delete_moves_to_trash_and_backups_page_restores():
    assert "delete_ssh_key" in JS and "移到已刪除" in JS
    for method in ("list_deleted_ssh_keys", "restore_deleted_ssh_key", "purge_deleted_ssh_key",
                   "list_config_backups", "read_config_backup", "restore_config_backup", "open_backup_folder"):
        assert method in JS, method


def test_folder_picker_only_changes_ssh_dir_from_ssh_page():
    assert JS.count("api('set_ssh_directory'") == 1
    assert "TbDirPicker.open" in JS and "select_folder" in JS
    assert "km-picker-dialog" in JS  # picker hosted in a modal so it is not hidden behind dialogs


def test_git_page_profiles_and_effective_check():
    for method in ("list_git_profiles", "save_git_profile", "delete_git_profile", "fix_profile_order",
                   "check_effective_git_config", "get_key_usage", "suggest_ssh_filename", "ssh_filename_taken"):
        assert method in JS, method
    assert "resolved_path" in JS


def test_css_uses_kit_tokens_and_narrow_layouts():
    assert "var(--tb-" in CSS
    assert "@media (max-width: 1100px)" in CSS and "@media (max-width: 700px)" in CSS
