from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN
from .entity import BoardEntity


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([BoardSensor(hass.data[DOMAIN], "board")])


class BoardSensor(BoardEntity, SensorEntity):
    """The entity the TV app watches. State is the id of the item showing; the message rides in an attribute,
    so it has no 255-character limit. Kept out of history: it changes often and can be large."""

    _unrecorded_attributes = frozenset({"message", "timer", "queue"})

    @property
    def native_value(self) -> str:
        return self.board.current.id if self.board.current else "idle"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        cur = self.board.current
        return {
            "message": cur.message if cur else "",
            "priority": cur.priority if cur else None,
            "timer": self.board.timer,
            "queue": [{"id": i.id, "priority": i.priority} for i in self.board.queue.items],
        }
