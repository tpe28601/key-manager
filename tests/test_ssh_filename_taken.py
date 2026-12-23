"""ssh_filename_taken only looks at plain file names inside the SSH folder."""
from __future__ import annotations

import pytest

from key_manager.web import api_beta3


@pytest.fixture()
def api(monkeypatch, tmp_path):
    ssh = tmp_path / "ssh"
    ssh.mkdir()
    (ssh / "id_a").write_text("x", encoding="utf-8")
    (tmp_path / "outside").write_text("x", encoding="utf-8")
    monkeypatch.setattr(api_beta3, "get_ssh_dir", lambda: ssh)
    return api_beta3.KeyManagerApi(window_getter=lambda: None)


@pytest.mark.parametrize("name", ["../outside", "..\\outside", "..", ".", "C:/Windows", "//host/share/x", "a:b", "a b"])
def test_rejects_names_that_are_not_plain_file_names(api, name):
    result = api.ssh_filename_taken(name)
    assert result["ok"] is False
    assert "taken" not in result


def test_rejects_an_absolute_path_that_exists(api, tmp_path):
    assert api.ssh_filename_taken(str(tmp_path / "outside"))["ok"] is False


def test_plain_and_empty_names_work_as_before(api):
    assert api.ssh_filename_taken(" id_a ") == {"ok": True, "taken": True}
    assert api.ssh_filename_taken("id_b") == {"ok": True, "taken": False}
    assert api.ssh_filename_taken("") == {"ok": True, "taken": False}
