"""What the board shows: a priority queue with rotation, free of Home Assistant so it tests on its own.

alert   shows at once, newest first, until its duration runs out.
normal  waits its turn, shows once for its duration, then goes.
ambient rotates on the cadence whenever nothing else is queued, until cleared, replaced or expired.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

ALERT, NORMAL, AMBIENT = "alert", "normal", "ambient"
PRIORITIES = (ALERT, NORMAL, AMBIENT)
DEFAULT_DURATION = {ALERT: 60.0, NORMAL: 120.0, AMBIENT: None}


@dataclass
class Item:
    id: str
    message: str
    priority: str
    duration: float | None
    posted: float
    shown_at: float | None = None

    def expires(self) -> float | None:
        if self.duration is None:
            return None
        if self.priority == NORMAL:
            return None if self.shown_at is None else self.shown_at + self.duration
        return self.posted + self.duration


@dataclass
class BoardQueue:
    cadence: float = 60.0
    rotate: bool = True
    items: list[Item] = field(default_factory=list)
    rot_index: int = 0
    rot_at: float | None = None  # when the current ambient item came up; None while something else shows

    def post(self, item: Item) -> None:
        """Add an item, or replace the one with the same id in place (ambient keeps its rotation slot)."""
        for i, old in enumerate(self.items):
            if old.id == item.id:
                if old.priority == item.priority == NORMAL and old.shown_at is not None:
                    item.shown_at = old.shown_at
                self.items[i] = item
                return
        self.items.append(item)

    def clear(self, item_id: str | None = None) -> bool:
        before = len(self.items)
        self.items = [i for i in self.items if item_id is not None and i.id != item_id]
        return len(self.items) != before

    def _expire(self, now: float) -> None:
        self.items = [i for i in self.items if (e := i.expires()) is None or e > now]

    def _of(self, priority: str) -> list[Item]:
        return [i for i in self.items if i.priority == priority]

    def current(self, now: float) -> Item | None:
        """The item to show at `now`. Advances rotation and starts normal items' clocks."""
        self._expire(now)
        if alerts := self._of(ALERT):
            self.rot_at = None
            return max(alerts, key=lambda i: i.posted)
        if normals := self._of(NORMAL):
            self.rot_at = None
            if normals[0].shown_at is None:
                normals[0].shown_at = now
            return normals[0]
        ambient = self._of(AMBIENT)
        if not ambient:
            self.rot_at = None
            return None
        if self.rot_at is None:
            self.rot_at = now
        elif self.rotate and len(ambient) > 1 and self.cadence > 0:
            steps = int((now - self.rot_at) // self.cadence)
            self.rot_index += steps
            self.rot_at += steps * self.cadence
        return ambient[self.rot_index % len(ambient)]

    def next_change(self, now: float) -> float | None:
        """When current() may next return something different, or None if only a post can change it."""
        times = [e for i in self.items if (e := i.expires()) is not None]
        if self.rot_at is not None and self.rotate and len(self._of(AMBIENT)) > 1 and self.cadence > 0:
            times.append(self.rot_at + self.cadence)
        later = [t for t in times if t > now]
        return min(later) if later else None

    def as_dict(self) -> dict[str, Any]:
        return {
            "cadence": self.cadence,
            "rotate": self.rotate,
            "items": [asdict(i) for i in self.items],
            "rot_index": self.rot_index,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> BoardQueue:
        return cls(
            cadence=float(data.get("cadence", 60.0)),
            rotate=bool(data.get("rotate", True)),
            items=[Item(**i) for i in data.get("items", [])],
            rot_index=int(data.get("rot_index", 0)),
        )
