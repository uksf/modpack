#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Script of the telemetry capture setting, run on every machine when the setting changes.
        Off finishes the outgoing capture and removes every handler, then writes kind 42 with area "all" and state 0, and only then sets the pause. A row written while detaching stays before the off marker. After the pause, a producer writes only rows that describe the recording, not the battlefield: kind 26 producer admission, kind 18 mission header, kind 20 mission end, and the kind 42 pause row. Uploads, seal and stop work unchanged.
        On resumes capture in the same recording: it writes kind 42 with area "all" and state 1, then installs the handlers again, claiming every local entity with kind 12. Optional areas switched off in the Zeus panel stay off.
        Nothing changes while capture is not open, after seal, or when the producer is already in the requested state.
    Parameter(s):
        0: Capture enabled <BOOL>
    Return Value:
        None
    Example:
        [false] call uksf_telemetry_fnc_captureEnable
*/
params ["_enabled"];
if (!GVAR(captureActive) || {GVAR(sealStarted)} || {_enabled isNotEqualTo GVAR(capturePaused)}) exitWith {};
if (_enabled) exitWith {
    GVAR(capturePaused) = false;
    [42, ["all", 1]] call FUNC(eventEmit);
    [true] call FUNC(captureHandlers);
    INFO_1("capture resumed producer %1",GVAR(producerId));
};
[false] call FUNC(captureHandlers);
[42, ["all", 0]] call FUNC(eventEmit);
call FUNC(captureFlush);
GVAR(capturePaused) = true;
INFO_1("capture paused producer %1",GVAR(producerId));
