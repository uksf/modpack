#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Once a second, drop deleted entities from the watch list and enrol a living watched entity that is local again but not sampled. Sampled entities are passed over without a claim. Owner disconnect does not always raise Local; shots, deaths and seat changes in the meantime are claimed by their handlers.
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
    if (local _x && {alive _x} && {(_x getVariable [QGVAR(captureSerial), -1]) < 0}) then {[_x] call FUNC(captureOwn)};
} forEach GVAR(captureWatched);
