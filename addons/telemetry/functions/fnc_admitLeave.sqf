#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Drop a disconnected machine and write kind 27 for its producer, so the next connection gets a new producer id.

    Parameter(s):
        0: Direct play id <NUMBER>
        1: Player uid <STRING>
        2: Player name <STRING>
        3: Join in progress <BOOL>
        4: Machine owner <NUMBER>
        5: Steam id string <STRING>

    Return Value:
        None

    Example:
        addMissionEventHandler ["PlayerDisconnected", {_this call uksf_telemetry_fnc_admitLeave}]
*/
params ["", "", "", "", "_owner"];

private _state = GVAR(admitted) getOrDefault [_owner, []];
GVAR(admitted) deleteAt _owner;
if (_state isNotEqualTo []) then {
    [27, [_state select 0]] call FUNC(eventEmit);
};
