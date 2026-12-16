#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Change one optional area on the server. Remote requests require an assigned curator.
    Parameter(s):
        0: Area <STRING>
        1: Enabled <BOOL>
    Return Value:
        Accepted <BOOL>
    Example:
        ["markers", false] call uksf_telemetry_fnc_setArea
*/
params ["_area", "_enabled"];
if (!isServer || {!GVAR(captureActive)} || {!(_area in GVAR(areas))} || {!(_enabled isEqualType true)}) exitWith {false};
if (isRemoteExecuted && {allCurators findIf {
    private _unit = getAssignedCuratorUnit _x;
    !isNull _unit && {owner _unit == remoteExecutedOwner}
} < 0}) exitWith {false};
private _disabled = +GVAR(disabledAreas);
if ((_area in _disabled) isNotEqualTo _enabled) exitWith {true};
if (_enabled) then {_disabled deleteAt (_disabled find _area)} else {_disabled pushBack _area};
private _authorisedAreaChange = true;
[_disabled] call FUNC(applyAreas);
[_disabled] remoteExecCall [QFUNC(applyAreas), -2];
true
