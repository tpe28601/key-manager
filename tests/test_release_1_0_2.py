from conftest import CURRENT, CURRENT_FILEVERS  # noqa: E402
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_release_metadata_is_1_0_2():
    from key_manager import metadata

    assert metadata.APP_VERSION == CURRENT
    assert metadata.APP_VERSION_LABEL == CURRENT
    assert f'version = "{CURRENT}"' in (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    version_info = (ROOT / "version_info.txt").read_text(encoding="utf-8")
    assert CURRENT in version_info
    build = (ROOT / "build_windows_exe.bat").read_text(encoding="utf-8")
    assert f"Key Manager {CURRENT}" in build
