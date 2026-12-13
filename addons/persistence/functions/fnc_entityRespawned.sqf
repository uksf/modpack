#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles entity respawned

    Parameter(s):
        EntityRespawned params

    Return Value:
        None

    Example:
        [_entity, _corpse] call uksf_persistence_fnc_entityRespawned
*/
params ["_entity", "_corpse"];

if !(isPlayer _entity) exitWith {};

TRACE_2("EntityRespawned",_entity,_corpse);
[_entity, _corpse] call FUNC(gatePlay);
