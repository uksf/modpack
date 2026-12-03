#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Shows every local thermal beacon object for the first interval of each flash period and deletes objects whose unit died or was deleted. The server switches the beacon state off

    Parameters:
        0: Arguments <ARRAY>
        1: Handler ID <NUMBER>

    Return value:
        Nothing

    Example:
        [[], _id] call uksf_equipment_fnc_thermalBeaconFlash
*/
params ["", "_id"];

private _lit = CBA_missionTime % THERMAL_BEACON_FLASH_PERIOD < THERMAL_BEACON_FLASH_INTERVAL;
private _litChanged = _lit isNotEqualTo GVAR(thermalBeaconLit);
GVAR(thermalBeaconLit) = _lit;

GVAR(thermalBeacons) = GVAR(thermalBeacons) select {
    _x params ["_unit", "_beacon"];
    if (!alive _unit || {isNull _beacon}) then {
        deleteVehicle _beacon;
        false
    } else {
        if (_litChanged) then { _beacon hideObject !_lit };
        true
    };
};

if (GVAR(thermalBeacons) isEqualTo []) then {
    [_id] call CBA_fnc_removePerFrameHandler;
    GVAR(thermalBeaconPFH) = -1;
};
