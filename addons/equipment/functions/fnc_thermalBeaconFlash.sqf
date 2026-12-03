#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Shows every local thermal beacon object for the first interval of each flash period and switches off beacons whose local unit died, was deleted, or no longer carries the item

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
private _checkItems = floor CBA_missionTime != GVAR(thermalBeaconCheckSecond);
GVAR(thermalBeaconCheckSecond) = floor CBA_missionTime;

private _switchOff = [];
GVAR(thermalBeacons) = GVAR(thermalBeacons) select {
    _x params ["_unit", "_beacon"];
    if (!alive _unit || {isNull _beacon}) then {
        if (!isNull _unit && {local _unit}) then { _switchOff pushBack _unit };
        deleteVehicle _beacon;
        false
    } else {
        if (_checkItems && {local _unit} && {!([_unit, QGVAR(thermalBeacon)] call ace_common_fnc_hasItem)}) then {
            _switchOff pushBack _unit;
        };
        if (_litChanged) then { _beacon hideObject !_lit };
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
