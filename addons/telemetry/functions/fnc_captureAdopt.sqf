#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Once a second, drop deleted entities from the watch list and re-attach capture to a living watched entity that is local again. Owner disconnect does not always raise Local, and a shot after that would otherwise be missed.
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
GVAR(captureWatched) = GVAR(captureWatched) select {!isNull _x};
{
    if (local _x && {alive _x} && {!(_x getVariable [QGVAR(captureTracked), false])}) then {
        [12, [netId _x]] call FUNC(eventEmit);
        [_x] call FUNC(captureTrack);
    };
} forEach GVAR(captureWatched);
