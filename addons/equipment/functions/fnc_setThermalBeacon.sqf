#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Turns a unit's thermal beacon on or off for every machine, including JIP

    Parameters:
        0: Unit <OBJECT>
        1: On <BOOL>

    Return value:
        Nothing

    Example:
        [player, true] call uksf_equipment_fnc_setThermalBeacon
*/
params ["_unit", "_on"];

_unit setVariable [QGVAR(thermalBeacon), _on, true];
private _jipId = format [QGVAR(thermalBeacon_%1), netId _unit];
if (_on) then {
    [QGVAR(thermalBeacon), [_unit, true], _jipId] call CBA_fnc_globalEventJIP;
    [_jipId, _unit] call CBA_fnc_removeGlobalEventJIP;
} else {
    [_jipId] call CBA_fnc_removeGlobalEventJIP;
    [QGVAR(thermalBeacon), [_unit, false]] call CBA_fnc_globalEvent;
};
