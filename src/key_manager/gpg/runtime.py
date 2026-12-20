from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
import threading

from key_manager.command import CommandResult, run_command
from key_manager.git.git_for_windows import describe_missing
from .git_gpg import find_git_bash


_GPG_PROCESS_LOCK = threading.RLock()
Runner = Callable[..., CommandResult]


def _runner_or_default(runner: Runner | None) -> Runner:
    return run_command if runner is None else runner


def run_git_gpg(
    args: Sequence[str],
    *,
    timeout: float = 60.0,
    env: Mapping[str, str] | None = None,
    input_text: str | None = None,
    bash_path=None,
    runner: Runner | None = None,
    exclusive: bool = True,
) -> CommandResult:
    """Run gpg inside a Git Bash login shell.

    Arguments are forwarded through Bash positional parameters instead of
    interpolated into the command string. This preserves the same Git Bash
    environment the user relies on while avoiding shell quoting/injection
    problems. It deliberately leaves GnuPG storage/environment to Git Bash.
    """
    runner = _runner_or_default(runner)
    # exclusive=False: key generation waits on the Pinentry window for up to
    # 5 minutes; holding the lock that long froze every other page (1.4.0).
    if not exclusive:
        return _run(args, timeout, env, input_text, bash_path, runner)
    with _GPG_PROCESS_LOCK:
        return _run(args, timeout, env, input_text, bash_path, runner)


def _run(args, timeout, env, input_text, bash_path, runner) -> CommandResult:
    bash = bash_path or find_git_bash()
    if bash is None:
        return CommandResult(127, "", describe_missing("Git Bash（bin\\bash.exe）"))
    command = [
        str(bash),
        "-lc",
        'exec gpg "$@"',
        "key-manager",
        *list(args),
    ]
    if input_text is None:
        return runner(command, timeout=timeout, env=env)
    return runner(command, timeout=timeout, env=env, input_text=input_text)
