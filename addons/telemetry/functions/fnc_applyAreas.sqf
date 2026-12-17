#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Apply the server snapshot. An update with a revision no newer than the one already applied is ignored, so a late or repeated copy cannot undo a newer switch change or emit duplicate rows. Capture start installs the current snapshot regardless of revision. Record changed states before restarting handlers. A new producer records every existing gap.
    Parameter(s):
        0: Disabled areas <ARRAY>
        1: Snapshot revision, raised by the server on each change <NUMBER>
        2: Initialise capture <BOOL> (Optional)
    Return Value:
        None
    Example:
        [["markers"], 3] call uksf_telemetry_fnc_applyAreas
*/
params ["_disabled", "_revision", ["_start", false]];
if (isRemoteExecuted && {remoteExecutedOwner != 2} && {isNil "_authorisedAreaChange"}) exitWith {};
if (!_start && {_revision <= GVAR(areasRevision)}) exitWith {};
GVAR(areasRevision) = _revision;
private _previous = GVAR(disabledAreas);
GVAR(disabledAreas) = _disabled;
if (!GVAR(captureActive)) exitWith {};
{
    private _enabled = !(_x in _disabled);
    if (_start || {_enabled isEqualTo (_x in _previous)}) then {
        if (!_start || {!_enabled}) then {[42, [_x, parseNumber _enabled]] call FUNC(eventEmit)};
        [_x, _enabled] call FUNC(areaHandlers);
    };
} forEach GVAR(areas);
