#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Stop local capture and synchronously hand off buffered rows. A cost sample in progress ends without a report. A paused producer has no capture handlers to remove and stops the same way.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureStop
*/
if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
GVAR(measuring) = false;
GVAR(costSample) = GVAR(costSample) + 1;
if (isServer && {isNil QGVAR(missionEnded)}) then {
    GVAR(missionEnded) = true;
    [20, []] call FUNC(eventEmit);
};
if (!GVAR(capturePaused)) then {[false] call FUNC(captureHandlers)};
{removeMissionEventHandler _x} forEach GVAR(captureEndHandlers);
GVAR(captureEndHandlers) = [];
call FUNC(captureFlush);
GVAR(captureActive) = false;
GVAR(capturePaused) = false;
GVAR(captureRings) = [];
