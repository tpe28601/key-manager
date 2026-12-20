"""Deleted SSH keys go to <ssh dir>/.km-deleted/<stamp>/ instead of vanishing (1.4.0).

The files stay inside the user's own SSH folder, so their permissions do not
change and nothing private is copied into Key Manager's data folder. The
backups page lists them and can move them back.
"""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

TRASH_DIR = ".km-deleted"
_STAMP = re.compile(r"^\d{8}-\d{6}(?:-\d+)?$")
_RECORD = "deleted.json"


def trash_root(ssh_dir: Path) -> Path:
    return Path(ssh_dir) / TRASH_DIR


def _new_slot(ssh_dir: Path) -> Path:
    root = trash_root(ssh_dir)
    root.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    counter = 1
    while True:
        slot = root / (stamp if counter == 1 else f"{stamp}-{counter}")
        try:
            slot.mkdir()
            return slot
        except FileExistsError:
            counter += 1


def move_key_to_trash(ssh_dir: Path, name: str, files: list[Path], *, fingerprint: str = "",
                      comment: str = "") -> dict[str, Any]:
    existing = [Path(f) for f in files if Path(f).exists()]
    if not existing:
        raise FileNotFoundError(f"找不到 SSH Key 檔案：{name}")
    slot = _new_slot(ssh_dir)
    moved: list[str] = []
    try:
        for path in existing:
            shutil.move(str(path), str(slot / path.name))
            moved.append(path.name)
    except Exception:
        for file_name in moved:  # put back what already moved
            try:
                shutil.move(str(slot / file_name), str(Path(ssh_dir) / file_name))
            except OSError:
                pass
        shutil.rmtree(slot, ignore_errors=True)
        raise
    record = {"name": name, "files": moved, "fingerprint": fingerprint, "comment": comment,
              "deleted": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
    (slot / _RECORD).write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"id": slot.name, "path": str(slot), **record}


def list_trash(ssh_dir: Path) -> list[dict[str, Any]]:
    root = trash_root(ssh_dir)
    if not root.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for slot in root.iterdir():
        if not slot.is_dir() or not _STAMP.match(slot.name):
            continue
        try:
            record = json.loads((slot / _RECORD).read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError):
            record = {}
        files = sorted(p.name for p in slot.iterdir() if p.is_file() and p.name != _RECORD)
        if not files:
            continue
        name = str(record.get("name") or Path(files[0]).stem)
        conflict = [f for f in files if (Path(ssh_dir) / f).exists()]
        items.append({
            "id": slot.name, "name": name, "files": files, "path": str(slot),
            "fingerprint": str(record.get("fingerprint", "")), "comment": str(record.get("comment", "")),
            "deleted": str(record.get("deleted", "")), "restorable": not conflict, "conflict": conflict,
        })
    items.sort(key=lambda item: item["id"], reverse=True)
    return items


def _slot(ssh_dir: Path, slot_id: str) -> Path:
    if not _STAMP.match(str(slot_id)):
        raise ValueError(f"無效的已刪除項目：{slot_id}")
    slot = trash_root(ssh_dir) / str(slot_id)
    if not slot.is_dir():
        raise FileNotFoundError(f"找不到已刪除的 SSH Key：{slot_id}")
    return slot


def restore_from_trash(ssh_dir: Path, slot_id: str) -> dict[str, Any]:
    slot = _slot(ssh_dir, slot_id)
    files = [p for p in slot.iterdir() if p.is_file() and p.name != _RECORD]
    conflict = [p.name for p in files if (Path(ssh_dir) / p.name).exists()]
    if conflict:
        raise FileExistsError("SSH 資料夾已有同名檔案：" + "、".join(conflict))
    for path in files:
        shutil.move(str(path), str(Path(ssh_dir) / path.name))
    shutil.rmtree(slot, ignore_errors=True)
    _drop_empty_root(ssh_dir)
    return {"id": slot_id, "files": [p.name for p in files]}


def purge_from_trash(ssh_dir: Path, slot_id: str) -> None:
    slot = _slot(ssh_dir, slot_id)
    shutil.rmtree(slot)
    _drop_empty_root(ssh_dir)


def _drop_empty_root(ssh_dir: Path) -> None:
    root = trash_root(ssh_dir)
    try:
        if root.is_dir() and not any(root.iterdir()):
            os.rmdir(root)
    except OSError:
        pass
