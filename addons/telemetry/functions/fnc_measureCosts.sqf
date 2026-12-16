#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Share one three-second sample between concurrent viewers. Report microseconds per rendered or simulated frame in area order. A sample with no frames, or one that ends after capture stopped, is logged and not reported.
    Parameter(s):
        0: Viewer owner <NUMBER>
    Return Value:
        None
    Example:
        [3] remoteExecCall ["uksf_telemetry_fnc_measureCosts", 0]
*/
params ["_viewer"];
if (remoteExecutedOwner != 2 || {!GVAR(captureActive)}) exitWith {};
if (GVAR(measuring)) exitWith {GVAR(viewers) pushBackUnique _viewer};
GVAR(viewers) = [_viewer];
GVAR(costs) = createHashMap;
GVAR(measuring) = true;
[{
    params ["_begin"];
    GVAR(measuring) = false;
    private _frames = diag_frameNo - _begin;
    if (_frames <= 0 || {!GVAR(captureActive)}) exitWith {
        WARNING_3("cost sample dropped for producer %1 (%2): %3 frames",GVAR(producerId),GVAR(role),_frames);
    };
    private _values = (["frame"] + GVAR(areas)) apply {round (1000000 * (GVAR(costs) getOrDefault [_x, 0]) / _frames)};
    {
        [QGVAR(costReport), [GVAR(producerId), GVAR(role), _frames, _values], _x] call CBA_fnc_ownerEvent;
    } forEach GVAR(viewers);
}, [diag_frameNo], 3] call CBA_fnc_waitAndExecute;
