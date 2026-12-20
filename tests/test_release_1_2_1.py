from conftest import CURRENT, CURRENT_FILEVERS  # noqa: E402
"""v1.2.1 split folder settings (Profiles) into its own nav page and fixed the
directory picker painting behind modal dialogs (native dialog top layer)."""

from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "src" / "key_manager" / "web" / "static"


def test_release_metadata_is_current():
    from key_manager import metadata

    assert metadata.APP_VERSION == CURRENT
    assert metadata.APP_VERSION_LABEL == CURRENT
    manifest = json.loads((ROOT / "tool.json").read_text(encoding="utf-8"))
    assert manifest["version"] == CURRENT
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    assert "## v1.2.2" in changelog
    assert changelog.index("## v1.2.2") < changelog.index("## v1.2.1")

