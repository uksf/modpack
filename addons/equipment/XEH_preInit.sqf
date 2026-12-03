#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

["CAManBase", "initPost", FUNC(randomizeEquipment)] call CBA_fnc_addClassEventHandler;

GVAR(thermalBeacons) = [];
GVAR(thermalBeaconPFH) = -1;
GVAR(thermalBeaconLit) = false;
GVAR(thermalBeaconCheckSecond) = -1;
[QGVAR(thermalBeacon), FUNC(thermalBeaconEvent)] call CBA_fnc_addEventHandler;
