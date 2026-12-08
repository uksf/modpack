#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Fills the Drones app list with the live drones in cTab's UAV list and their distance from the player.
        Keeps the selected drone selected. Runs when the app opens and on each cTab list update.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_droneList
*/
if (isNull APP_CTRL(droneList)) exitWith {};

private _selected = GVAR(drones) param [lbCurSel APP_CTRL(droneList), objNull];
GVAR(drones) = (missionNamespace getVariable ["cTabUAVlist", []]) select {alive _x};
lbClear APP_CTRL(droneList);
{
    APP_CTRL(droneList) lbAdd format ["%1 (%2)", getText (configOf _x >> "displayName"), (cTab_player distance2D _x) call FUNC(formatDistance)];
} forEach GVAR(drones);
private _index = GVAR(drones) find _selected;
if (_index < 0 && {GVAR(drones) isNotEqualTo []}) then {
    _index = 0;
};
APP_CTRL(droneList) lbSetCurSel _index;
call FUNC(droneRefresh);
