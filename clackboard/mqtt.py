"""MQTT bridge with Home Assistant discovery. Messages land on a queue the render loop drains."""

import json
import queue

import paho.mqtt.client as mqtt

from .chars import COLS, ROWS, layout


def parse(payload):
    """Accept plain text, {"text": ...}, {"characters": [[...]]} or a bare 6x22 code array."""
    text = payload.decode("utf-8", "replace").strip()
    try:
        data = json.loads(text)
    except ValueError:
        return layout(text)
    if isinstance(data, dict):
        if "characters" in data:
            data = data["characters"]
        else:
            return layout(str(data.get("text", "")))
    if isinstance(data, list) and len(data) == ROWS and all(isinstance(r, list) and len(r) == COLS for r in data):
        return [[int(v) for v in r] for r in data]
    return layout(str(data))


class Bridge:
    def __init__(self, host, port=1883, user=None, password=None, prefix="clackboard"):
        self.inbox = queue.Queue()
        self.prefix = prefix
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"{prefix}-display")
        if user:
            self.client.username_pw_set(user, password)
        self.client.will_set(f"{prefix}/availability", "offline", retain=True)
        self.client.on_connect = self._on_connect
        self.client.on_message = self._on_message
        self.client.connect_async(host, port)
        self.client.loop_start()

    def _on_connect(self, client, userdata, flags, reason, props):
        p = self.prefix
        client.subscribe(f"{p}/message")
        client.publish(f"{p}/availability", "online", retain=True)
        device = {"identifiers": [p], "name": "ClackBoard", "model": "Split-flap simulator", "manufacturer": "Viewbridge"}
        client.publish(f"homeassistant/text/{p}/config", json.dumps({
            "name": "Message", "unique_id": f"{p}_message", "object_id": f"{p}_message",
            "command_topic": f"{p}/message", "state_topic": f"{p}/state",
            "value_template": "{{ value_json.text }}",
            "availability_topic": f"{p}/availability", "max": 255, "icon": "mdi:message-text",
            "device": device,
        }), retain=True)

    def _on_message(self, client, userdata, msg):
        self.inbox.put((parse(msg.payload), msg.payload.decode("utf-8", "replace")))

    def publish_state(self, text, codes):
        self.client.publish(f"{self.prefix}/state", json.dumps({"text": text, "characters": codes}), retain=True)

    def close(self):
        self.client.publish(f"{self.prefix}/availability", "offline", retain=True)
        self.client.loop_stop()
        self.client.disconnect()
