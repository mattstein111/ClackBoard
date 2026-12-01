import pathlib
import sys

import pytest

# The harness ships its own empty custom_components package; import ours first so HA finds clackboard.
sys.path.insert(0, str(pathlib.Path(__file__).parents[2]))
import custom_components  # noqa: E402,F401

pytest_plugins = "pytest_homeassistant_custom_component"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield
