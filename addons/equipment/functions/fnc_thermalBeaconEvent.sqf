#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Creates or removes the local heat-source object for a unit's thermal beacon. On the server, adds or removes the unit from the death and item watch

    Parameters:
        0: Unit <OBJECT>
        1: On <BOOL>

    Return value:
        Nothing

    Example:
        [_unit, true] call uksf_equipment_fnc_thermalBeaconEvent
*/
params ["_unit", "_on"];

if (isServer) then {
    GVAR(thermalBeaconWatched) = GVAR(thermalBeaconWatched) - [_unit];
    if (_on && {alive _unit}) then {
        GVAR(thermalBeaconWatched) pushBack _unit;
        if (GVAR(thermalBeaconWatchPFH) == -1) then {
            GVAR(thermalBeaconWatchPFH) = [FUNC(thermalBeaconWatch), THERMAL_BEACON_WATCH_TICK] call CBA_fnc_addPerFrameHandler;
        };
    };
};

if (!hasInterface) exitWith {};

GVAR(thermalBeacons) = GVAR(thermalBeacons) select {
    _x params ["_beaconUnit", "_beacon"];
    if (_beaconUnit isEqualTo _unit) then {
        deleteVehicle _beacon;
        false
    } else {
        true
    };
};

if (!_on || {!alive _unit}) exitWith {};

private _beacon = "Sign_Sphere25cm_F" createVehicleLocal [0, 0, 0];
_beacon attachTo [_unit, THERMAL_BEACON_OFFSET, "head", true];
_beacon setObjectScale THERMAL_BEACON_SCALE;
_beacon setObjectTexture [0, "#(argb,8,8,3)color(0,0,0,1)"];
_beacon hideObject !GVAR(thermalBeaconLit);
GVAR(thermalBeacons) pushBack [_unit, _beacon];

if (GVAR(thermalBeaconPFH) == -1) then {
    GVAR(thermalBeaconPFH) = [FUNC(thermalBeaconFlash), THERMAL_BEACON_TICK] call CBA_fnc_addPerFrameHandler;
};
