#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Shows every local thermal beacon object for the first interval of each flash period and removes beacons whose unit died, was deleted, or no longer carries the item

    Parameters:
        0: Arguments <ARRAY>
        1: Handler ID <NUMBER>

    Return value:
        Nothing

    Example:
        [[], _id] call uksf_equipment_fnc_thermalBeaconFlash
*/
params ["", "_id"];

GVAR(thermalBeaconLit) = CBA_missionTime % THERMAL_BEACON_FLASH_PERIOD < THERMAL_BEACON_FLASH_INTERVAL;
private _switchOff = [];
GVAR(thermalBeacons) = GVAR(thermalBeacons) select {
    _x params ["_unit", "_beacon"];
    if (!alive _unit || {isNull _beacon}) then {
        deleteVehicle _beacon;
        false
    } else {
        if (local _unit && {!([_unit, QGVAR(thermalBeacon)] call ace_common_fnc_hasItem)}) then {
            _switchOff pushBack _unit;
        };
        _beacon hideObject !GVAR(thermalBeaconLit);
        true
    };
};

{
    [_x, false] call FUNC(setThermalBeacon);
} forEach _switchOff;

if (GVAR(thermalBeacons) isEqualTo []) then {
    [_id] call CBA_fnc_removePerFrameHandler;
    GVAR(thermalBeaconPFH) = -1;
};
