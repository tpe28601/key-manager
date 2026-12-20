from conftest import CURRENT, CURRENT_FILEVERS  # noqa: E402
"""v1.2.0 added folder-scoped Git settings (includeIf Profiles) and key usage locations."""

from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "src" / "key_manager" / "web" / "static"


def test_release_metadata_is_1_2_0():
    from key_manager import metadata

    assert metadata.APP_VERSION == CURRENT
    assert metadata.APP_VERSION_LABEL == CURRENT
    assert CURRENT_FILEVERS in (ROOT / "version_info.txt").read_text(encoding="utf-8")
    manifest = json.loads((ROOT / "tool.json").read_text(encoding="utf-8"))
    assert manifest["version"] == CURRENT


def test_1_2_modules_import_and_expose_api():
    from key_manager.git import profiles
    from key_manager.ssh import sshconfig
    from key_manager import usage
    from key_manager.web.api_beta3 import KeyManagerApi

    assert hasattr(profiles, "save_profile") and hasattr(profiles, "check_effective_config")
    assert hasattr(sshconfig, "parse_ssh_config")
    assert hasattr(usage, "collect_key_usage")
    for name in (
        "list_git_profiles",
        "save_git_profile",
        "delete_git_profile",
        "check_effective_git_config",
        "fix_profile_order",
        "get_key_usage",
        "open_backup_folder",
        "select_folder",
    ):
        assert callable(getattr(KeyManagerApi, name)), name


def test_docs_cover_profiles_and_worktree_limitation():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")

    # 共用格式的 README 只列功能；includeIf 與 worktree 的說明在文件網站和規格檔
    assert "不同資料夾" in readme
    spec = (ROOT / "docs" / "SPEC-1.2-profiles.md").read_text(encoding="utf-8")
    assert "includeIf" in spec and "worktree" in spec
    assert "## v1.2.0" in changelog
    assert changelog.index("## v1.2.0") < changelog.index("## v1.1.1")
