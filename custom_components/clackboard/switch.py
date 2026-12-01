from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN
from .entity import BoardEntity


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([RotationSwitch(hass.data[DOMAIN], "rotation")])


class RotationSwitch(BoardEntity, SwitchEntity):
    @property
    def is_on(self) -> bool:
        return self.board.queue.rotate

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.board.set_rotation(rotate=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.board.set_rotation(rotate=False)
