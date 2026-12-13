#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Redeploys a player who was already admitted. Admission is
        uksf_persistence_fnc_decidePlay, before the engine spawns them.
        A player who was not admitted is left on the respawn screen.

    Parameter(s):
        0: Unit <OBJECT>
        1: Corpse <OBJECT>

    Return Value:
        None

    Example:
        [_entity, _corpse] call uksf_persistence_fnc_gatePlay
*/
params ["_entity", "_corpse"];

if (!isServer) exitWith {};
if (isNull _entity) exitWith {};
private _uid = getPlayerUID _entity;
if (GVAR(admittedUids) find _uid < 0) exitWith {};
private _first = [GVAR(hashFirstRespawn), _uid] call CBA_fnc_hashGet;
if (_first isEqualTo false) exitWith {
    deleteVehicle _corpse;
};
[GVAR(hashFirstRespawn), _uid, false] call CBA_fnc_hashSet;
diag_log text format ["[LC] play spawned %1", _uid];
[QGVAR(firstRespawn), nil, _entity] call CBA_fnc_targetEvent;
deleteVehicle _corpse;
