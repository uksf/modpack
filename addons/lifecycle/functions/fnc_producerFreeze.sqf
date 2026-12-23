#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Indexes the frozen producers by owner and the frozen player
        connections by identity. Called with the open capture members when
        freeze is entered.

    Parameter(s):
        0: Producers, [[owner, producer id], ...] <ARRAY>

    Return Value:
        None

    Example:
        [[2, 1]] call uksf_lifecycle_fnc_producerFreeze
*/
params [["_producers", [], [[]]]];

GVAR(producers) = _producers;
GVAR(producerOwners) = createHashMap;
GVAR(waiting) = createHashMap;
{
    _x params ["_owner", "_producerId"];
    GVAR(producerOwners) set [_producerId, _owner];
} forEach GVAR(producers);
GVAR(present) = createHashMap;
{
    _x params ["_uid", "_owner", "_join"];
    GVAR(present) set [[_owner, _join], _uid];
} forEach GVAR(members);
GVAR(unreleased) = +GVAR(present);
INFO_2("freeze members %1 producers %2",GVAR(members),GVAR(producers));
