#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        One server decision at first respawn. Play opens only when
        uksf_lifecycle_fnc_canPlay is true. A refusal stays pending and
        retries through the same decision. The frozen roster is not touched.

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
private _first = [GVAR(hashFirstRespawn), _uid] call CBA_fnc_hashGet;
if (_first isEqualTo false) exitWith {
    deleteVehicle _corpse;
};

if (call EFUNC(lifecycle,canPlay)) exitWith {
    [GVAR(hashFirstRespawn), _uid, false] call CBA_fnc_hashSet;
    diag_log text format ["[LC] play admitted %1", _uid];
    [QGVAR(firstRespawn), nil, _entity] call CBA_fnc_targetEvent;
    deleteVehicle _corpse;
};

diag_log text format ["[LC] play refused %1", _uid];
deleteVehicle _corpse;
if (missionNamespace getVariable [QGVAR(playPending) + _uid, false]) exitWith {};
missionNamespace setVariable [QGVAR(playPending) + _uid, true];
[{
    params ["_args", "_idPFH"];
    _args params ["_entity", "_uid"];
    if (isNull _entity) exitWith {
        missionNamespace setVariable [QGVAR(playPending) + _uid, false];
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if (call EFUNC(lifecycle,canPlay)) then {
        missionNamespace setVariable [QGVAR(playPending) + _uid, false];
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        [_entity, objNull] call FUNC(gatePlay);
    };
}, 0.5, [_entity, _uid]] call CBA_fnc_addPerFrameHandler;
