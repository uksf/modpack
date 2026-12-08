#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Runs on the server. Sends a drone's task to the machine where the drone's crew group is local, because waypoints belong to the group and the group can be local to a different machine than the vehicle.
        A new task from a handset gets the next revision number of the drone, and the server keeps it as the drone's latest task. A task that comes back with an older revision than the latest is dropped, so a delayed retry cannot replace a newer order.
        Records which machine runs each escort, so the escort can be sent again when that machine disconnects.

    Parameter(s):
        0: Drone <OBJECT>
        1: Task as [task, point, requester] for a new task, [task, point, requester, revision] for a retry, or [] to send the latest task again (optional) <ARRAY>

    Return Value:
        Nothing

    Example:
        [_drone] call uksf_ctab_fnc_droneRoute
*/
params ["_drone", ["_taskData", [], [[]]]];

private _latest = _drone getVariable [QGVAR(droneTaskServer), []];
private _revision = _latest param [3, 0];
switch (true) do {
    case (_taskData isEqualTo []): {
        _taskData = _latest;
    };
    case (count _taskData < 4): {
        _taskData = (_taskData select [0, 3]) + [_revision + 1];
        _drone setVariable [QGVAR(droneTaskServer), _taskData];
        _revision = _revision + 1;
    };
};
if (_taskData isEqualTo [] || {(_taskData select 3) < _revision}) exitWith {};

GVAR(escorts) = GVAR(escorts) select {alive (_x select 0) && {_x select 0 != _drone}};

private _group = _drone call FUNC(droneGroup);
if (!alive _drone || {isNull _group}) exitWith {};

private _owner = groupOwner _group;
if (_taskData select 0 == "escort") then {
    GVAR(escorts) pushBack [_drone, _owner];
};
[QGVAR(droneTask), [_drone, _taskData], _owner] call CBA_fnc_ownerEvent;
