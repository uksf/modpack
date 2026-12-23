#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Clears the admission record of one departed connection on the next
        frame, only when it still holds that identity, so the disconnect
        store of the same disconnect still sees it and a stale disconnect
        never clears a replacement connection.

    Parameter(s):
        PlayerDisconnected arguments <ARRAY>

    Return Value:
        None

    Example:
        ["", "76561198000000000", "", "", 3, 4] call uksf_lifecycle_fnc_leave
*/
params ["", "_uid", "", "", "_owner", "_join"];

[{
    params ["_uid", "_identity"];
    if (((GVAR(admissions) getOrDefault [_uid, []]) param [0, []]) isEqualTo _identity) then {
        GVAR(admissions) deleteAt _uid;
    };
}, [_uid, [_owner, _join]]] call CBA_fnc_execNextFrame;
