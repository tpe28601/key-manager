from __future__ import annotations

from pathlib import Path

from key_manager.git.git_for_windows import DEFAULT_GIT_ROOT, find_git_bash_exe, find_git_gpg_exe

FIXED_GIT_BASH = DEFAULT_GIT_ROOT + r"\bin\bash.exe"
FIXED_GIT_GPG = DEFAULT_GIT_ROOT + r"\usr\bin\gpg.exe"


def find_git_bash() -> Path | None:
    """Return Git for Windows' Bash executable (wherever Git is installed)."""
    return find_git_bash_exe()


def find_git_bundled_gpg() -> Path | None:
    """Return Git for Windows' bundled gpg.exe for Git configuration."""
    return find_git_gpg_exe()


def git_bash_gpg_available() -> bool:
    return find_git_bash() is not None
