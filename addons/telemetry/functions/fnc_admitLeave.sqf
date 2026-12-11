#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Drop a disconnected machine so the next connection gets a new producer id.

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
params ["_id", "_uid", "_name", "_jip", "_owner"];

GVAR(admitted) deleteAt _owner;
private _finished = [];
{
    private _state = GVAR(admitState) get _x;
    if ((_state select 0) isEqualTo _owner) then {
        [27, [_x]] call FUNC(eventEmit);
        _finished pushBack _x;
    };
} forEach (keys GVAR(admitState));
diag_log format ["[uksf_telemetry] leave owner=%1 type=%2 matched=%3", _owner, typeName _owner, _finished];
{
    GVAR(admitState) deleteAt _x;
} forEach _finished;
