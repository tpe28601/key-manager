from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class GPGKeyInfo:
    fingerprint: str
    user_id: str
    name: str
    email: str
    algorithm: str
    created_at: datetime
    expires_at: datetime | None
    has_secret_key: bool
    validity: str = ""  # gpg --with-colons field 2 of the primary key: e=expired, r=revoked, …

    @property
    def revoked(self) -> bool:
        return self.validity == "r"

    def expired(self, now: datetime | None = None) -> bool:
        if self.validity == "e":
            return True
        if self.expires_at is None:
            return False
        current = now or datetime.now(tz=self.expires_at.tzinfo)
        return self.expires_at <= current

    def days_left(self, now: datetime | None = None) -> int | None:
        if self.expires_at is None:
            return None
        current = now or datetime.now(tz=self.expires_at.tzinfo)
        return int((self.expires_at - current).total_seconds() // 86400)

    def state(self, now: datetime | None = None, soon_days: int = 30) -> str:
        """ok | soon (expires within soon_days) | expired | revoked"""
        if self.revoked:
            return "revoked"
        if self.expired(now):
            return "expired"
        left = self.days_left(now)
        if left is not None and left <= soon_days:
            return "soon"
        return "ok"
