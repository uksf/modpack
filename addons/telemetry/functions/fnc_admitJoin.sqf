#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Admit one PlayerConnected machine.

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
        call uksf_telemetry_fnc_admitJoin
*/
params ["_id", "_uid", "_name", "_jip", "_owner"];

[_owner, _uid, _name] call FUNC(admitOwner);
