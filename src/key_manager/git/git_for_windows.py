"""Locate the Git for Windows installation (git, ssh tools, Git Bash, gpg).

1.4.0: Git is no longer assumed to live in C:\\Program Files\\Git. The root is
found once and cached, in this order:
  1. KM_GIT_ROOT (explicit override; honoured on every OS so tests can point it
     at a fake layout)
  2. C:\\Program Files\\Git, C:\\Program Files (x86)\\Git
  3. the git.exe on PATH (…\\cmd\\git.exe, …\\bin\\git.exe, …\\mingw64\\bin\\git.exe)
  4. %LOCALAPPDATA%\\Programs\\Git (per-user installer), %USERPROFILE%\\scoop\\apps\\git\\current
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path

DEFAULT_GIT_ROOT = r"C:\Program Files\Git"
FIXED_GIT_EXE = DEFAULT_GIT_ROOT + r"\cmd\git.exe"
FIXED_GIT_SSH = DEFAULT_GIT_ROOT + r"\usr\bin\ssh.exe"
FIXED_GIT_SSH_ADD = DEFAULT_GIT_ROOT + r"\usr\bin\ssh-add.exe"
FIXED_GIT_SSH_AGENT = DEFAULT_GIT_ROOT + r"\usr\bin\ssh-agent.exe"
FIXED_GIT_SSH_KEYGEN = DEFAULT_GIT_ROOT + r"\usr\bin\ssh-keygen.exe"
FIXED_GIT_SSH_ASKPASS_CANDIDATES = (
    DEFAULT_GIT_ROOT + r"\mingw64\libexec\git-core\git-gui--askpass.exe",
    DEFAULT_GIT_ROOT + r"\mingw64\libexec\git-core\git-askpass.exe",
)

_ASKPASS_RELATIVE = (
    ("mingw64", "libexec", "git-core", "git-gui--askpass.exe"),
    ("mingw64", "libexec", "git-core", "git-askpass.exe"),
)

_cached_root: Path | None = None
_cache_key: tuple | None = None


def _is_windows() -> bool:
    return os.name == "nt"


def _looks_like_root(root: Path) -> bool:
    return (root / "cmd" / "git.exe").is_file() or (root / "bin" / "git.exe").is_file()


def _root_from_git_exe(exe: Path) -> Path | None:
    for depth in (2, 3):  # cmd\git.exe, bin\git.exe -> parents[1]; mingw64\bin\git.exe -> parents[2]
        if len(exe.parents) >= depth:
            root = exe.parents[depth - 1]
            if _looks_like_root(root):
                return root
    return None


def _candidates() -> list[Path]:
    found: list[Path] = []
    for name in ("ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"):
        value = os.environ.get(name, "").strip()
        if value:
            found.append(Path(value) / "Git")
    found.append(Path(DEFAULT_GIT_ROOT))
    on_path = shutil.which("git")
    if on_path:
        root = _root_from_git_exe(Path(on_path).resolve())
        if root is not None:
            found.append(root)
    local = os.environ.get("LOCALAPPDATA", "").strip()
    if local:
        found.append(Path(local) / "Programs" / "Git")
    profile = os.environ.get("USERPROFILE", "").strip()
    if profile:
        found.append(Path(profile) / "scoop" / "apps" / "git" / "current")
    return found


def git_root() -> Path | None:
    """Root folder of Git for Windows, or None when it cannot be found."""
    global _cached_root, _cache_key
    override = os.environ.get("KM_GIT_ROOT", "").strip()
    key = (override, os.environ.get("PATH", ""))
    if _cache_key == key and (_cached_root is None or _cached_root.is_dir()):
        return _cached_root
    root: Path | None = None
    if override:
        candidate = Path(override).expanduser()
        root = candidate if candidate.is_dir() else None
    elif _is_windows():
        root = next((c for c in _candidates() if _looks_like_root(c)), None)
    _cached_root, _cache_key = root, key
    return root


def reset_cache() -> None:
    global _cached_root, _cache_key
    _cached_root = _cache_key = None


def _tool(*relative: str) -> Path | None:
    root = git_root()
    if root is None:
        return None
    candidate = root.joinpath(*relative)
    return candidate if candidate.is_file() else None


def find_git_for_windows() -> Path | None:
    return _tool("cmd", "git.exe") or _tool("bin", "git.exe")


def find_git_ssh() -> Path | None:
    return _tool("usr", "bin", "ssh.exe")


def find_git_ssh_add() -> Path | None:
    return _tool("usr", "bin", "ssh-add.exe")


def find_git_ssh_agent() -> Path | None:
    return _tool("usr", "bin", "ssh-agent.exe")


def find_git_ssh_keygen() -> Path | None:
    return _tool("usr", "bin", "ssh-keygen.exe")


def find_git_ssh_askpass() -> Path | None:
    for relative in _ASKPASS_RELATIVE:
        candidate = _tool(*relative)
        if candidate is not None:
            return candidate
    return None


def find_git_bash_exe() -> Path | None:
    return _tool("bin", "bash.exe")


def find_git_gpg_exe() -> Path | None:
    return _tool("usr", "bin", "gpg.exe")


def describe_missing(tool: str) -> str:
    root = git_root()
    if root is None:
        return f"找不到 Git for Windows（找過 {DEFAULT_GIT_ROOT}、PATH 上的 git、%LOCALAPPDATA%\\Programs\\Git）"
    return f"Git for Windows（{root}）裡找不到 {tool}"
