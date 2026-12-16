#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Request one capture cost sample on behalf of an assigned curator.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        [] remoteExecCall ["uksf_telemetry_fnc_requestCosts", 2]
*/
if (!isServer || {!GVAR(captureActive)}) exitWith {};
private _viewer = remoteExecutedOwner;
if (_viewer < 2 || {allCurators findIf {
    private _unit = getAssignedCuratorUnit _x;
    !isNull _unit && {owner _unit == _viewer}
} < 0}) exitWith {};
[_viewer] remoteExecCall [QFUNC(measureCosts), 0];
