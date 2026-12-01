"""ClackBoard: a message queue for the split-flap board, exposed as one sensor the TV app watches."""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .board import Board
from .const import DOMAIN, SPEEDS, STYLES
from .queue import NORMAL, PRIORITIES

PLATFORMS = [Platform.SENSOR, Platform.SWITCH, Platform.NUMBER]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

POST_SCHEMA = vol.Schema({
    vol.Required("message"): vol.Any(cv.string, list, dict),
    vol.Optional("priority", default=NORMAL): vol.In(PRIORITIES),
    vol.Optional("duration"): cv.time_period,
    vol.Optional("id"): cv.string,
    vol.Optional("transition"): vol.In(STYLES),
    vol.Optional("speed"): vol.In(SPEEDS),
})
CLEAR_SCHEMA = vol.Schema({vol.Optional("id"): cv.string})
TIMER_START_SCHEMA = vol.Schema({vol.Required("duration"): cv.time_period})


def _board(hass: HomeAssistant) -> Board:
    if (board := hass.data.get(DOMAIN)) is None:
        raise ServiceValidationError("ClackBoard is not set up")
    return board


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    @callback
    def post(call: ServiceCall) -> None:
        d = call.data
        _board(hass).post(
            d["message"], d["priority"],
            d["duration"].total_seconds() if "duration" in d else None,
            d.get("id"), d.get("transition"), d.get("speed"),
        )

    @callback
    def clear(call: ServiceCall) -> None:
        _board(hass).clear(call.data.get("id"))

    def timer(action: str):
        @callback
        def handle(call: ServiceCall) -> None:
            d = call.data.get("duration")
            _board(hass).timer_command(action, d.total_seconds() if d else None)
        return handle

    hass.services.async_register(DOMAIN, "post", post, POST_SCHEMA)
    hass.services.async_register(DOMAIN, "clear", clear, CLEAR_SCHEMA)
    hass.services.async_register(DOMAIN, "timer_start", timer("start"), TIMER_START_SCHEMA)
    for action in ("pause", "resume", "cancel"):
        hass.services.async_register(DOMAIN, f"timer_{action}", timer(action), vol.Schema({}))
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    board = Board(hass)
    await board.async_load()
    hass.data[DOMAIN] = board
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if ok := await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        hass.data.pop(DOMAIN).shutdown()
    return ok
