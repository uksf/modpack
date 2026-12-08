#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Builds the Drones app panel.
        The list shows the friendly drones from cTab's UAV list and updates on each cTab list update. A click on the map sets the task point. The buttons task the selected drone.

    Parameter(s):
        0: cTab display <DISPLAY>
        1: App content group <CONTROL>
        2: Map control <CONTROL>

    Return Value:
        Nothing

    Example:
        [_display, _group, _map] call uksf_ctab_fnc_droneOpen
*/
params ["", "_group", "_map"];

[_group, "cTab_RscText", [0.04, 0.02, 0.92, 0.08], "Drones"] call FUNC(createCtrl);
uiNamespace setVariable [QGVAR(droneList), [_group, QGVAR(listBox), [0.04, 0.11, 0.92, 0.33]] call FUNC(createCtrl)];
uiNamespace setVariable [QGVAR(droneInfo), [_group, [0.04, 0.46, 0.92, 0.22]] call FUNC(createInfo)];

{
    _x params ["_text", "_task", "_rect"];
    private _button = [_group, _rect, _text, {
        params ["_button"];
        [_button getVariable QGVAR(task)] call FUNC(droneSend);
    }] call FUNC(createButton);
    _button setVariable [QGVAR(task), _task];
} forEach [
    ["Observe point", "observe", [0.04, 0.7, 0.44, 0.09]],
    ["Escort me", "escort", [0.52, 0.7, 0.44, 0.09]],
    ["Hold", "hold", [0.04, 0.81, 0.44, 0.09]],
    ["Return", "return", [0.52, 0.81, 0.44, 0.09]]
];

APP_CTRL(droneList) ctrlAddEventHandler ["LBSelChanged", {call FUNC(droneRefresh)}];

[_map, {
    params ["_position"];
    GVAR(dronePoint) = _position;
    call FUNC(droneRefresh);
}] call FUNC(addMapClickHandler);

GVAR(drones) = [];
call FUNC(droneList);
