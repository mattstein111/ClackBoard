from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity

from .board import Board
from .const import DOMAIN


class BoardEntity(Entity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, board: Board, key: str) -> None:
        self.board = board
        self._attr_unique_id = key
        self._attr_translation_key = key
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, "board")}, name="ClackBoard")

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.board.listen(self.async_write_ha_state))
