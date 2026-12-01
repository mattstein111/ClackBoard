"""The board's state in Home Assistant: the queue, the timer, storage, and telling entities when to update."""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, TIMES_UP_SECONDS
from .queue import DEFAULT_DURATION, BoardQueue, Item


def compose(message: Any, transition: str | None, speed: str | None) -> str:
    """The string the TV parses: plain text, or JSON when it carries a grid or a transition."""
    if not isinstance(message, str):
        message = json.dumps(message if isinstance(message, dict) else {"characters": message})
    if not (transition or speed):
        return message
    try:
        data = json.loads(message)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        data = {"text": message} if data is None else {"characters": data}
    if transition:
        data["transition"] = transition
    if speed:
        data["speed"] = speed
    return json.dumps(data, separators=(",", ":"))


class Board:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.queue = BoardQueue()
        self.timer: dict[str, float | None] | None = None  # {"ends_at": epoch s, "paused": s left or None}
        self.current: Item | None = None
        self._store: Store[dict[str, Any]] = Store(hass, 1, DOMAIN)
        self._listeners: list[Callable[[], None]] = []
        self._unsub: CALLBACK_TYPE | None = None
        self._seq = 0
        self.sources: list[Any] = []  # content sources, started by __init__

    async def async_load(self) -> None:
        if data := await self._store.async_load():
            self.queue = BoardQueue.from_dict(data.get("queue", {}))
            self.timer = data.get("timer")
        self.refresh()

    @callback
    def listen(self, fn: Callable[[], None]) -> Callable[[], None]:
        self._listeners.append(fn)
        return lambda: self._listeners.remove(fn)

    @callback
    def post(self, message: Any, priority: str, duration: float | None = None, item_id: str | None = None,
             transition: str | None = None, speed: str | None = None, weight: float = 1.0) -> None:
        if item_id is None:
            self._seq += 1
            item_id = f"{priority}-{int(dt_util.utcnow().timestamp())}-{self._seq}"
        self.queue.post(Item(
            id=item_id,
            message=compose(message, transition, speed),
            priority=priority,
            duration=DEFAULT_DURATION[priority] if duration is None else duration,
            posted=dt_util.utcnow().timestamp(),
            weight=weight,
        ))
        self.refresh()

    @callback
    def clear(self, item_id: str | None = None) -> None:
        self.queue.clear(item_id)
        self.refresh()

    @callback
    def set_rotation(self, rotate: bool | None = None, cadence: float | None = None) -> None:
        if rotate is not None:
            self.queue.rotate = rotate
        if cadence is not None:
            self.queue.cadence = cadence
        self.refresh()

    @callback
    def timer_command(self, action: str, duration: float | None = None) -> None:
        now = dt_util.utcnow().timestamp()
        t = self.timer
        if action == "start" and duration and duration > 0:
            self.timer = {"ends_at": now + duration, "paused": None}
        elif action == "pause" and t and t["paused"] is None and t["ends_at"] > now:
            self.timer = {"ends_at": t["ends_at"], "paused": math.ceil(t["ends_at"] - now)}
        elif action == "resume" and t and t["paused"] is not None:
            self.timer = {"ends_at": now + t["paused"], "paused": None}
        elif action == "cancel":
            self.timer = None
        self.refresh()

    @callback
    def refresh(self, _now: datetime | None = None) -> None:
        """Recompute what shows, schedule the next change, save, and update entities."""
        now = dt_util.utcnow().timestamp()
        if self.timer and self.timer["paused"] is None and now >= self.timer["ends_at"] + TIMES_UP_SECONDS:
            self.timer = None
        self.current = self.queue.current(now)
        if self._unsub:
            self._unsub()
            self._unsub = None
        times = [t for t in [self.queue.next_change(now)] if t is not None]
        if self.timer and self.timer["paused"] is None:
            times.append(self.timer["ends_at"] + TIMES_UP_SECONDS)
        if times:
            self._unsub = async_track_point_in_utc_time(
                self.hass, self.refresh, datetime.fromtimestamp(min(times) + 0.05, timezone.utc))
        self._store.async_delay_save(lambda: {"queue": self.queue.as_dict(), "timer": self.timer}, 1)
        for fn in list(self._listeners):
            fn()

    @callback
    def shutdown(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
