#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Apply the server snapshot. A snapshot older than the one already applied is ignored, so a late copy cannot undo a newer switch change. Record changed states before restarting handlers. A new producer records every existing gap.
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
if (_revision < GVAR(areasRevision)) exitWith {};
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
