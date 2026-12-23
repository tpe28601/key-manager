"""Git config writes that fail must not look like success, and file names are validated."""
from __future__ import annotations

import pytest

from key_manager.git import profiles


def test_add_include_if_reports_a_key_git_rejects(git_env):
    # git exits 1 for a key with a newline and writes nothing.
    before = profiles.global_config_path().read_bytes()
    with pytest.raises(profiles.ProfileError):
        profiles.add_include_if("gitdir/i:C:/a\nb/", "C:/p.gitconfig")
    assert profiles.global_config_path().read_bytes() == before


@pytest.mark.parametrize("folder", ["C:/a\nb", "C:/a\rb", "C:/a\tb", "C:/a\x00b", "C:/a\x7fb"])
def test_save_profile_rejects_control_characters_before_writing(git_env, folder):
    before = profiles.global_config_path().read_bytes()
    with pytest.raises(profiles.ProfileError, match="控制字元"):
        profiles.save_profile({"name": "Work", "folders": ["C:/ok", folder],
                               "fields": {"user.email": "a@example.com"}})
    assert profiles.global_config_path().read_bytes() == before
    assert not list(profiles.profiles_dir().glob("*.gitconfig"))


def test_restore_deleted_profile_reports_a_rejected_condition(git_env):
    before = profiles.global_config_path().read_bytes()
    deleted = {"id": "work", "name": "Work", "note": "", "conditions": ["gitdir/i:C:/a\nb/"]}
    with pytest.raises(profiles.ProfileError):
        profiles._restore_deleted_profile("work", b"[user]\n\tname = A\n", deleted)
    assert profiles.global_config_path().read_bytes() == before
    assert not (profiles.profiles_dir() / "work.gitconfig").exists()


def test_reading_missing_values_is_still_not_an_error(git_env):
    assert profiles.read_include_if() == []
    assert profiles.read_global_value("user.signingkey") == ""
