#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles entity respawned. The respawned unit is in play, so its
        disconnect stores the player; the unit a player holds on the respawn
        screen before that never is. The first respawn of a connection
        redeploys the player.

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
_entity setVariable [QGVAR(inPlay), true];

private _uid = getPlayerUID _entity;
private _firstRespawn = [GVAR(hashFirstRespawn), _uid] call CBA_fnc_hashGet;
if (_firstRespawn) then {
    [GVAR(hashFirstRespawn), _uid, false] call CBA_fnc_hashSet;
    [QGVAR(firstRespawn), nil, _entity] call CBA_fnc_targetEvent;
};

deleteVehicle _corpse;
