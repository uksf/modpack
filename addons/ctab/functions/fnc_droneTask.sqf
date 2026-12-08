#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Runs a drone's task on the machine where the drone's crew group is local.
        Observe and Escort circle the task point. Hold and Return stop at it when the drone can hover, and circle it otherwise. A ground drone drives to the point and stops.
        Observe goes to the point. Escort follows the requester, checked every few seconds and moved only when the requester has moved far enough. Hold stays at the current position. Return goes to where the handset holder stood when they sent it.
        When the crew group is not local, or stops being local during an escort, the task goes back to the server, which sends it to the new owner. A new owner starts an escort at the task point and then follows the requester.
        A task with an older revision than the last task that this machine ran for the drone is ignored. An escort stops when a newer task runs, without waiting for the public task variable.
        When the escort requester dies or disconnects, including when the disconnected unit stays alive as AI, the task becomes Observe at the last escort point.

    Parameter(s):
        0: Drone <OBJECT>
        1: Task as [task, point, requester, revision] <ARRAY>

    Return Value:
        Nothing

    Example:
        [_drone, ["observe", _point, player, 3]] call uksf_ctab_fnc_droneTask
*/
params ["_drone", ["_taskData", [], [[]]]];

private _group = _drone call FUNC(droneGroup);
if (_taskData isEqualTo [] || {!alive _drone} || {isNull _group}) exitWith {};
if (!local _group) exitWith {
    [{[QGVAR(droneRoute), _this] call CBA_fnc_serverEvent}, [_drone, _taskData], DRONE_REROUTE_DELAY] call CBA_fnc_waitAndExecute;
};

_taskData params [["_task", ""], ["_point", []], ["_requester", objNull], ["_revision", 0]];
if (_revision < (_drone getVariable [QGVAR(droneTaskRevision), 0])) exitWith {};
_drone setVariable [QGVAR(droneTaskRevision), _revision];

[_drone getVariable [QGVAR(droneEscort), -1]] call CBA_fnc_removePerFrameHandler;
_drone setVariable [QGVAR(droneEscort), -1];

if (_point isEqualTo []) then {_point = getPosASL _drone};
if (_task == "escort" && {!alive _requester || {!isPlayer _requester}}) then {
    _task = "observe";
    _drone setVariable [QGVAR(droneTask), [_task, _point, objNull], true];
};
[_drone, _point, _task in ["hold", "return"]] call FUNC(droneMove);

if (_task == "escort") then {
    _drone setVariable [QGVAR(droneEscort), [{
        params ["_args", "_handle"];
        _args params ["_drone", "_requester", "_target", "_revision"];
        if (!alive _drone || {(_drone getVariable [QGVAR(droneTaskRevision), 0]) != _revision}) exitWith {
            [_handle] call CBA_fnc_removePerFrameHandler;
        };
        if (!alive _requester || {!isPlayer _requester}) exitWith {
            [_handle] call CBA_fnc_removePerFrameHandler;
            _drone setVariable [QGVAR(droneTask), ["observe", _target, objNull], true];
        };
        if (!local (_drone call FUNC(droneGroup))) exitWith {
            [_handle] call CBA_fnc_removePerFrameHandler;
            [QGVAR(droneRoute), [_drone]] call CBA_fnc_serverEvent;
        };
        private _position = getPosASL _requester;
        if (_position distance2D _target < DRONE_ESCORT_MOVE) exitWith {};
        _args set [2, _position];
        _drone setVariable [QGVAR(droneTask), ["escort", _position, _requester], true];
        [_drone, _position] call FUNC(droneMove);
    }, DRONE_ESCORT_INTERVAL, [_drone, _requester, _point, _revision]] call CBA_fnc_addPerFrameHandler];
};
