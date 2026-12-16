#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Once a second, enrol a living unsampled watched entity that is local again. Owner disconnect does not always raise Local, and a rested entity can become alive again without a locality change; shots, deaths and seat changes in the meantime are claimed by their handlers.
    Parameter(s):
        0: Time <NUMBER>
    Return Value:
        None
    Example:
        [diag_tickTime] call uksf_telemetry_fnc_captureAdopt
*/
params ["_now"];
if (_now < GVAR(captureNextAdopt)) exitWith {};
GVAR(captureNextAdopt) = _now + 1;
{
    private _unit = GVAR(capturePending) getOrDefault [_x, objNull];
    if (isNull _unit) then {
        GVAR(capturePending) deleteAt _x;
    } else {
        if (local _unit && {alive _unit} && {(_unit getVariable [QGVAR(captureSerial), -1]) < 0}) then {[_unit] call FUNC(captureOwn)};
    };
} forEach (keys GVAR(capturePending));
