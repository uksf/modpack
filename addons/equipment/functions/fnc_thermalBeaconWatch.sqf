#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Server check that switches off every thermal beacon whose unit died or no longer carries the item, and drops deleted units

    Parameters:
        0: Arguments <ARRAY>
        1: Handler ID <NUMBER>

    Return value:
        Nothing

    Example:
        [[], _id] call uksf_equipment_fnc_thermalBeaconWatch
*/
params ["", "_id"];

private _switchOff = [];
GVAR(thermalBeaconWatched) = GVAR(thermalBeaconWatched) select {
    if (isNull _x) then {
        false
    } else {
        if (!alive _x || {!([_x, QGVAR(thermalBeacon)] call ace_common_fnc_hasItem)}) then {
            _switchOff pushBack _x;
        };
        true
    };
};

{
    [_x, false] call FUNC(setThermalBeacon);
} forEach _switchOff;

if (GVAR(thermalBeaconWatched) isEqualTo []) then {
    [_id] call CBA_fnc_removePerFrameHandler;
    GVAR(thermalBeaconWatchPFH) = -1;
};
