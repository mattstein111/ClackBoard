from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

DOMAIN = "clackboard"


async def add_board(hass: HomeAssistant, name: str, options: dict | None = None) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title=name, data={"name": name}, options=options or {}, version=2)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def post(hass, **data):
    await hass.services.async_call(DOMAIN, "post", data, blocking=True)


def showing(hass, board):
    return hass.states.get(f"sensor.{board}_board").attributes["message"]


async def tick(hass, freezer, seconds):
    freezer.tick(timedelta(seconds=seconds))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


async def test_add_boards_by_name(hass: HomeAssistant):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"name": "Kitchen"})
    assert result["type"] == "create_entry"
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"name": "Bedroom"})
    assert result["type"] == "create_entry"
    await hass.async_block_till_done()
    assert hass.states.get("sensor.kitchen_board").state == "idle"
    assert hass.states.get("sensor.bedroom_board").state == "idle"
    assert hass.states.get("binary_sensor.bedroom_occupied").state == "on"

    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"name": "kitchen"})
    assert result["type"] == "abort" and result["reason"] == "already_configured"


async def test_targeting(hass: HomeAssistant):
    await add_board(hass, "Kitchen")
    bedroom = await add_board(hass, "Bedroom")

    await post(hass, message="DINNER", entity_id="sensor.kitchen_board")
    assert showing(hass, "kitchen") == "DINNER"
    assert showing(hass, "bedroom") == ""

    await post(hass, message="DOORBELL", priority="alert")
    assert showing(hass, "kitchen") == "DOORBELL"
    assert showing(hass, "bedroom") == "DOORBELL"

    area = ar.async_get(hass).async_create("Upstairs")
    device = dr.async_entries_for_config_entry(dr.async_get(hass), bedroom.entry_id)[0]
    dr.async_get(hass).async_update_device(device.id, area_id=area.id)
    await hass.services.async_call(DOMAIN, "clear", {"area_id": area.id}, blocking=True)
    assert showing(hass, "bedroom") == ""
    assert showing(hass, "kitchen") == "DOORBELL"

    await hass.services.async_call(DOMAIN, "timer_start", {"entity_id": "sensor.bedroom_board",
                                                           "duration": {"minutes": 5}}, blocking=True)
    assert hass.states.get("sensor.bedroom_board").attributes["timer"] is not None
    assert hass.states.get("sensor.kitchen_board").attributes["timer"] is None


async def test_presence(hass: HomeAssistant, freezer):
    hass.states.async_set("binary_sensor.motion", "on")
    entry = await add_board(hass, "Den", {"presence": ["binary_sensor.motion"], "hold": 10})
    await post(hass, message="SUNNY", priority="ambient", id="weather")
    assert showing(hass, "den") == "SUNNY"

    hass.states.async_set("binary_sensor.motion", "off")
    await hass.async_block_till_done()
    assert showing(hass, "den") == "SUNNY"  # still within the hold time
    await tick(hass, freezer, 10 * 60 + 1)
    assert showing(hass, "den") == ""
    assert hass.states.get("binary_sensor.den_occupied").state == "off"

    # Alerts still show in an empty room; normal messages wait for someone to come back.
    await post(hass, message="DOORBELL", priority="alert", duration={"seconds": 30})
    assert showing(hass, "den") == "DOORBELL"
    await post(hass, message="PARCEL ARRIVED", duration={"seconds": 60})
    await tick(hass, freezer, 300)
    assert showing(hass, "den") == ""

    hass.states.async_set("binary_sensor.motion", "on")
    await hass.async_block_till_done()
    assert showing(hass, "den") == "PARCEL ARRIVED"
    assert hass.states.get("binary_sensor.den_occupied").state == "on"
    await tick(hass, freezer, 61)
    assert showing(hass, "den") == "SUNNY"

    # A sensor that drops out does not blank the board.
    hass.states.async_set("binary_sensor.motion", "unavailable")
    await tick(hass, freezer, 3600)
    assert showing(hass, "den") == "SUNNY"

    # Options set from the UI reload the board with the new sensors.
    flow = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(flow["flow_id"], {"hold": 5})
    assert result["type"] == "create_entry"
    await hass.async_block_till_done()
    assert entry.options == {"hold": 5}
    assert hass.states.get("binary_sensor.den_occupied").state == "on"


async def test_migrates_the_single_board(hass: HomeAssistant, hass_storage):
    entry = MockConfigEntry(domain=DOMAIN, title="ClackBoard", data={}, version=1)
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id,
                                                    identifiers={(DOMAIN, "board")}, name="ClackBoard")
    er.async_get(hass).async_get_or_create("sensor", DOMAIN, "board", config_entry=entry, device_id=device.id,
                                           suggested_object_id="living_room_clackboard_board")
    hass_storage[DOMAIN] = {"version": 1, "key": DOMAIN, "data": {"queue": {"items": [{
        "id": "weather", "message": "SUNNY", "priority": "ambient", "duration": None, "posted": 0}]}}}

    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.version == 2
    st = hass.states.get("sensor.living_room_clackboard_board")
    assert st.state == "weather" and st.attributes["message"] == "SUNNY"
    assert er.async_get(hass).async_get("sensor.living_room_clackboard_board").unique_id == f"{entry.entry_id}_board"
    assert DOMAIN not in hass_storage
    device = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)[0]
    assert device.identifiers == {(DOMAIN, entry.entry_id)}
