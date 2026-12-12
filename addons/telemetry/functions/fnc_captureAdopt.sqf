#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Re-attach capture when a watched entity is local again. Owner disconnect does not always raise Local, and a shot after that would otherwise be missed.
    Parameter(s):
        0: Time <NUMBER>
    Return Value:
        None
    Example:
        [diag_tickTime] call uksf_telemetry_fnc_captureAdopt
*/
params ["_now"];
if (_now < (missionNamespace getVariable [QGVAR(captureNextAdopt), 0])) exitWith {};
GVAR(captureNextAdopt) = _now + 1;
{
    if (!isNull _x && {local _x} && {!(_x getVariable [QGVAR(captureTracked), false])}) then {
        [12, [netId _x]] call FUNC(eventEmit);
        [_x] call FUNC(captureTrack);
    };
} forEach GVAR(captureWatched);
