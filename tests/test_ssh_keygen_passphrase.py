"""Creating SSH keys with ssh-keygen (no cryptography package): the passphrase goes through stdin."""

from __future__ import annotations

import os
import subprocess
import sys

import pytest

from key_manager.git import git_for_windows
from key_manager.ssh import generation

needs_git_keygen = pytest.mark.skipif(
    git_for_windows.find_git_ssh_keygen() is None, reason="Git for Windows is not installed"
)
windows_only = pytest.mark.skipif(os.name != "nt", reason="Windows picks between two ssh-keygen builds")


@pytest.fixture(autouse=True)
def no_cryptography(monkeypatch):
    monkeypatch.setitem(sys.modules, "cryptography", None)
    monkeypatch.setitem(sys.modules, "cryptography.hazmat.primitives", None)


@pytest.fixture()
def fresh_git_root():
    git_for_windows.reset_cache()
    yield
    git_for_windows.reset_cache()


def opens_with(private_path, passphrase: str) -> bool:
    exe = str(git_for_windows.find_git_ssh_keygen())
    return subprocess.run([exe, "-y", "-P", passphrase, "-f", str(private_path)],
                          capture_output=True, stdin=subprocess.DEVNULL, timeout=30).returncode == 0


@needs_git_keygen
@pytest.mark.parametrize("passphrase", ["test pass 1", "測試密碼123", " lead trail "])
def test_key_opens_only_with_the_given_passphrase(tmp_path, monkeypatch, passphrase):
    commands = []
    real_run = subprocess.run
    monkeypatch.setattr(subprocess, "run", lambda cmd, **kw: commands.append(cmd) or real_run(cmd, **kw))
    private_path, public_path = generation.generate_ssh_key(tmp_path, "id_test", "ed25519", "me@example.com", passphrase)
    assert len(commands) == 1
    assert not any(passphrase in str(part) for part in commands[0])
    assert public_path.read_text(encoding="utf-8").rstrip().endswith("me@example.com")
    assert opens_with(private_path, passphrase)
    assert not opens_with(private_path, "")
    assert not opens_with(private_path, "wrong-one")


@needs_git_keygen
def test_key_without_a_passphrase_still_works(tmp_path):
    private_path, _ = generation.generate_ssh_key(tmp_path, "id_test", "ed25519", "", "")
    assert opens_with(private_path, "")


@windows_only
def test_passphrase_without_git_for_windows_is_an_error(tmp_path, monkeypatch, fresh_git_root):
    monkeypatch.setenv("KM_GIT_ROOT", str(tmp_path / "no-git"))
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: pytest.fail("ssh-keygen must not start"))
    with pytest.raises(RuntimeError, match="Git for Windows"):
        generation.generate_ssh_key(tmp_path / "ssh", "id_test", "ed25519", "", "secret-pass")
    assert not list((tmp_path / "ssh").iterdir())


@pytest.mark.parametrize("passphrase", ["one\ntwo", "one\rtwo", "one\0two"])
def test_passphrase_that_does_not_fit_on_one_line_is_refused(tmp_path, monkeypatch, passphrase):
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: pytest.fail("ssh-keygen must not start"))
    with pytest.raises(ValueError, match="換行"):
        generation.generate_ssh_key(tmp_path, "id_test", "ed25519", "", passphrase)
