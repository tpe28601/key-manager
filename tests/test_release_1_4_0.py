"""1.4.0: ui-kit 4.0.1 rewrite and the 15 code-check fixes."""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from conftest import CURRENT

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "src" / "key_manager" / "web" / "static"


def test_version_is_1_4_0_with_ui_kit_4():
    tool = json.loads((ROOT / "tool.json").read_text(encoding="utf-8-sig"))
    assert CURRENT == "1.4.0"
    assert tool["uiKit"] == "4.0.1"


# ---- 1: folder match respects path boundaries -------------------------------------

def test_path_inside_respects_segment_boundary():
    from key_manager.git.profiles import path_inside

    assert path_inside("D:/Work", "D:/Work")
    assert path_inside("D:/Work/app", "D:/Work/")
    assert path_inside("d:\\work\\app", "D:/Work")
    assert not path_inside("D:/Workspace/app", "D:/Work")
    assert not path_inside("D:/Work", "")


# ---- 2: one backup per operation, original kept forever --------------------------

def test_backup_once_per_operation_and_pin_original(sandbox_local_appdata, tmp_path):
    from key_manager.git import profiles

    target = tmp_path / "cfg" / ".gitconfig"
    target.parent.mkdir()
    target.write_text("# version 0\n", encoding="utf-8")
    with profiles.single_backup():
        first = profiles.backup_file(target)
        target.write_text("# version 1\n", encoding="utf-8")
        again = profiles.backup_file(target)
    assert first == again
    backups = [p for p in profiles.backups_dir().iterdir() if p.name.startswith(".gitconfig.")]
    assert len(backups) == 1
    pinned = profiles.load_pinned()
    assert first.name in pinned

    for n in range(25):
        target.write_text(f"# version {n + 2}\n", encoding="utf-8")
        profiles.backup_file(target)
    names = sorted(p.name for p in profiles.backups_dir().iterdir() if p.name.startswith(".gitconfig."))
    assert first.name in names  # the original survives pruning
    assert first.read_text(encoding="utf-8") == "# version 0\n"
    assert any(item.get("pinned") for item in profiles.list_backups())


# ---- 3: Git for Windows discovery ---------------------------------------------------

def _fake_root(base: Path) -> Path:
    (base / "cmd").mkdir(parents=True)
    (base / "cmd" / "git.exe").write_bytes(b"")
    (base / "usr" / "bin").mkdir(parents=True)
    (base / "usr" / "bin" / "ssh-add.exe").write_bytes(b"")
    return base


def test_git_root_override_and_missing_message(monkeypatch, tmp_path):
    from key_manager.git import git_for_windows as gfw

    root = _fake_root(tmp_path / "PortableGit")
    monkeypatch.setenv("KM_GIT_ROOT", str(root))
    gfw.reset_cache()
    try:
        assert gfw.git_root() == root
        assert gfw.find_git_for_windows() == root / "cmd" / "git.exe"
        assert gfw.find_git_ssh_add() == root / "usr" / "bin" / "ssh-add.exe"
        assert gfw.find_git_gpg_exe() is None
        assert "gpg" in gfw.describe_missing("gpg").lower()
        monkeypatch.setenv("KM_GIT_ROOT", str(tmp_path / "nowhere"))
        assert gfw.git_root() is None
        assert gfw.describe_missing("git").startswith("找不到 Git for Windows")
    finally:
        monkeypatch.delenv("KM_GIT_ROOT")
        gfw.reset_cache()


def test_git_root_found_from_path_and_user_install(monkeypatch, tmp_path):
    from key_manager.git import git_for_windows as gfw

    monkeypatch.delenv("KM_GIT_ROOT", raising=False)
    monkeypatch.setattr(gfw, "_is_windows", lambda: True)
    for name in ("ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"):
        monkeypatch.setenv(name, str(tmp_path / "none" / name))
    monkeypatch.setattr(gfw, "DEFAULT_GIT_ROOT", str(tmp_path / "none" / "default"))
    monkeypatch.setenv("USERPROFILE", str(tmp_path / "profile"))

    on_path = _fake_root(tmp_path / "tools" / "Git")
    monkeypatch.setattr(gfw.shutil, "which", lambda _name: str(on_path / "cmd" / "git.exe"))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "local"))
    gfw.reset_cache()
    try:
        assert gfw.git_root() == on_path.resolve()

        monkeypatch.setattr(gfw.shutil, "which", lambda _name: None)
        monkeypatch.setenv("PATH", "changed")  # cache key includes PATH
        user = _fake_root(tmp_path / "local" / "Programs" / "Git")
        assert gfw.git_root() == user
    finally:
        gfw.reset_cache()


# ---- 4/5: GPG lock and cache ----------------------------------------------------------

def test_gpg_generation_does_not_hold_the_read_lock():
    src = (ROOT / "src" / "key_manager" / "gpg" / "generation.py").read_text(encoding="utf-8")
    assert "exclusive=False" in src


def test_gpg_listing_is_cached_until_invalidated(monkeypatch):
    from key_manager.gpg import discovery

    calls = []
    monkeypatch.setattr(discovery, "find_git_bash", lambda: Path("bash.exe"))
    monkeypatch.setattr(discovery, "_discover_uncached", lambda: calls.append(1) or [])
    discovery.invalidate_cache()
    discovery.discover_gpg_keys()
    discovery.discover_gpg_keys()
    assert len(calls) == 1
    discovery.discover_gpg_keys(fresh=True)
    assert len(calls) == 2
    discovery.invalidate_cache()
    discovery.discover_gpg_keys()
    assert len(calls) == 3


# ---- 6: GPG validity --------------------------------------------------------------------

def _gpg(validity="u", expires_in=None):
    from key_manager.gpg.models import GPGKeyInfo

    now = datetime.now(timezone.utc)
    return GPGKeyInfo(
        fingerprint="B" * 40, user_id="T <t@example.com>", name="T", email="t@example.com",
        algorithm="ed25519", created_at=now - timedelta(days=10),
        expires_at=(now + timedelta(days=expires_in)) if expires_in is not None else None,
        has_secret_key=True, validity=validity,
    )


def test_gpg_state():
    assert _gpg().state() == "ok"
    assert _gpg(expires_in=10).state() == "soon"
    assert _gpg(expires_in=-1).state() == "expired"
    assert _gpg(validity="e").state() == "expired"
    assert _gpg(validity="r", expires_in=300).state() == "revoked"


def test_parse_gpg_colons_reads_validity():
    from key_manager.gpg.discovery import parse_gpg_colons

    text = (
        "sec:r:255:22:AAAAAAAAAAAAAAAA:1700000000:::u:::scSC:::+::ed25519:::0:\n"
        "fpr:::::::::" + "C" * 40 + ":\n"
        "uid:r::::1700000000::HASH::Rev <rev@example.com>::::::::::0:\n"
    )
    keys = parse_gpg_colons(text, {"C" * 40})
    assert keys and keys[0].validity == "r" and keys[0].state() == "revoked"


def test_save_git_signing_refuses_expired_key(monkeypatch):
    from key_manager.web import api as api_module

    monkeypatch.setattr(api_module, "discover_gpg_keys", lambda: [_gpg(expires_in=-3)])
    called = []
    monkeypatch.setattr(api_module, "set_global_signing", lambda *a: called.append(a))
    result = api_module.KeyManagerApi(window_getter=lambda: None).save_git_signing("B" * 40, True)
    assert result["ok"] is False and "過期" in json.dumps(result, ensure_ascii=False)
    assert not called


# ---- 7: SSH delete goes to .km-deleted -------------------------------------------------

def test_ssh_trash_move_list_restore_purge(tmp_path):
    from key_manager.ssh import trash

    for name in ("id_a", "id_a.pub"):
        (tmp_path / name).write_text(name, encoding="utf-8")
    record = trash.move_key_to_trash(tmp_path, "id_a", [tmp_path / "id_a", tmp_path / "id_a.pub"],
                                     fingerprint="SHA256:x", comment="a@example.com")
    assert not (tmp_path / "id_a").exists()
    items = trash.list_trash(tmp_path)
    assert [i["name"] for i in items] == ["id_a"] and items[0]["restorable"]

    (tmp_path / "id_a.pub").write_text("new", encoding="utf-8")
    assert trash.list_trash(tmp_path)[0]["conflict"] == ["id_a.pub"]
    with pytest.raises(FileExistsError):
        trash.restore_from_trash(tmp_path, record["id"])
    (tmp_path / "id_a.pub").unlink()

    trash.restore_from_trash(tmp_path, record["id"])
    assert (tmp_path / "id_a").read_text(encoding="utf-8") == "id_a"
    assert not trash.trash_root(tmp_path).exists()

    second = trash.move_key_to_trash(tmp_path, "id_a", [tmp_path / "id_a", tmp_path / "id_a.pub"])
    trash.purge_from_trash(tmp_path, second["id"])
    assert trash.list_trash(tmp_path) == []
    assert not trash.trash_root(tmp_path).exists()
    with pytest.raises(ValueError):
        trash.restore_from_trash(tmp_path, "../x")


# ---- 12: SSH filename suggestion ---------------------------------------------------------

def test_suggest_ssh_filename_skips_taken_names(monkeypatch, tmp_path):
    from key_manager.web import api_beta3

    (tmp_path / "id_ed25519").write_text("x", encoding="utf-8")
    (tmp_path / "id_ed25519_2.pub").write_text("x", encoding="utf-8")
    monkeypatch.setattr(api_beta3, "get_ssh_dir", lambda: tmp_path)
    api = api_beta3.KeyManagerApi(window_getter=lambda: None)
    assert api.suggest_ssh_filename("ed25519")["filename"] == "id_ed25519_3"
    assert api.suggest_ssh_filename("rsa4096")["filename"] == "id_rsa"
    assert api.ssh_filename_taken("id_ed25519")["taken"] is True
    assert api.ssh_filename_taken("id_new")["taken"] is False


# ---- ~ paths in profiles and sshCommand ---------------------------------------------------

def test_profile_path_with_tilde_is_expanded(git_env, monkeypatch):
    from key_manager.git import profiles

    home = git_env / "home"
    (home / ".gitconfig-x").write_text("[user]\n\temail = x@example.com\n", encoding="utf-8")
    with (home / ".gitconfig").open("a", encoding="utf-8") as fh:
        fh.write('[includeIf "gitdir/i:~/x/"]\n\tpath = ~/.gitconfig-x\n')
    items = [p for p in profiles.list_profiles() if p["path"] == "~/.gitconfig-x"]
    assert items, profiles.list_profiles()
    assert items[0]["fields"]["user.email"] == "x@example.com"
    assert not any("Profile 檔不存在" in w for w in items[0]["warnings"])
    assert Path(items[0]["resolved_path"]) == home / ".gitconfig-x"
