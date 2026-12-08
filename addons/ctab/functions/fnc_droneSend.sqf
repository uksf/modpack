#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Stores a task for the selected drone in the Drones app on the drone for every machine, and asks the server to run it where the drone's crew group is local. The task also goes with the event, so the owner does not wait for the variable.
        A drone with no AI crew cannot take a task, and the app says so.
        The task point is the map point for Observe, the requester for Escort, the drone's current position for Hold, and the handset holder's position for Return.

    Parameter(s):
        0: Task: "observe", "escort", "hold", or "return" <STRING>

    Return Value:
        Nothing

    Example:
        ["hold"] call uksf_ctab_fnc_droneSend
*/
params ["_task"];

private _drone = GVAR(drones) param [lbCurSel APP_CTRL(droneList), objNull];
if (!alive _drone) exitWith {
    [APP_CTRL(droneInfo), ["Select a drone."]] call FUNC(setInfo);
};
if (isNull (_drone call FUNC(droneGroup))) exitWith {
    [APP_CTRL(droneInfo), ["This drone has no AI crew, so it cannot take a task."]] call FUNC(setInfo);
};
if (_task == "observe" && {GVAR(dronePoint) isEqualTo []}) exitWith {
    [APP_CTRL(droneInfo), ["Click the map to set the task point first."]] call FUNC(setInfo);
};

private _point = switch (_task) do {
    case "escort";
    case "return": {getPosASL cTab_player};
    case "hold": {getPosASL _drone};
    default {GVAR(dronePoint)};
};
private _taskData = [_task, _point, cTab_player];
_drone setVariable [QGVAR(droneTask), _taskData, true];
[QGVAR(droneRoute), [_drone, _taskData]] call CBA_fnc_serverEvent;
call FUNC(droneRefresh);
