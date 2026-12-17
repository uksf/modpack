#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Request one capture cost sample on behalf of an assigned curator. While server capture runs, a request from any other owner is logged and refused. A request while capture is stopped is ignored.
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
} < 0}) exitWith {
    private _curators = allCurators apply {[_x, getAssignedCuratorUnit _x, owner getAssignedCuratorUnit _x]};
    WARNING_2("cost request refused for owner %1: no assigned curator in %2",_viewer,_curators);
};
[_viewer] remoteExecCall [QFUNC(measureCosts), 0];
