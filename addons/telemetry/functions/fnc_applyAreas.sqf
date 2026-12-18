#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Apply the server snapshot. An update with a revision no newer than the one already applied is ignored, so a late or repeated copy cannot undo a newer switch change or emit duplicate rows. Capture start installs the current snapshot regardless of revision. Opening paused records each initially disabled area and does not install handlers. A paused producer records each changed area state and does not touch handlers. Switching an area off finishes that area's capture before the off marker. Resume installs handlers and records a disabled gap only when that state was not already recorded. When a revision was skipped, the status and turret baselines are invalidated, because the skipped change may have switched either area off and on.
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
private _missed = !_start && {_revision > GVAR(areasRevision) + 1};
GVAR(areasRevision) = _revision;
private _previous = GVAR(disabledAreas);
GVAR(disabledAreas) = _disabled;
if (!GVAR(captureActive)) exitWith {};
private _recordArea = {
    params ["_area", "_state"];
    if ((GVAR(areaRecorded) getOrDefault [_area, -1]) isEqualTo _state) exitWith {};
    [42, [_area, _state]] call FUNC(eventEmit);
    GVAR(areaRecorded) set [_area, _state];
};
if (GVAR(capturePaused)) then {
    {
        private _enabled = !(_x in _disabled);
        if (_start && {!_enabled}) then {
            [_x, 0] call _recordArea;
        } else {
            if (_enabled isEqualTo (_x in _previous)) then {
                [_x, parseNumber _enabled] call _recordArea;
            };
        };
    } forEach GVAR(areas);
} else {
    {
        private _enabled = !(_x in _disabled);
        if (_start || {_enabled isEqualTo (_x in _previous)}) then {
            if (!_start && {!_enabled}) then {
                [_x, false] call FUNC(areaHandlers);
                [_x, 0] call _recordArea;
            } else {
                if (!_start || {!_enabled}) then {[_x, parseNumber _enabled] call _recordArea};
                [_x, _enabled, _start] call FUNC(areaHandlers);
            };
        };
    } forEach GVAR(areas);
};
if (_missed) then {
    GVAR(statusGeneration) = GVAR(statusGeneration) + 1;
    GVAR(turretsGeneration) = GVAR(turretsGeneration) + 1;
};
