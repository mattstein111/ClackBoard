from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import BoardEntity


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([OccupiedSensor(entry, "occupied")])


class OccupiedSensor(BoardEntity, BinarySensorEntity):
    """On while the board shows content: someone is in the room, the hold time has not run out, or the board
    has no presence sensors. Automations can use it to switch the TV between ClackBoard and Art Mode."""

    _attr_device_class = BinarySensorDeviceClass.OCCUPANCY

    @property
    def is_on(self) -> bool:
        return self.board.present
