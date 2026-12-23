#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles entity killed

    Parameter(s):
        EntityKilled params

    Return Value:
        None

    Example:
        [_unit, _killer, _instigator, _useEffects] call uksf_persistence_fnc_entityKilled
*/
params ["_unit", "_killer", "_instigator", "_useEffects"];

if !(isPlayer _unit) exitWith {};

TRACE_4("EntityKilled",_unit,_killer,_instigator,_useEffects);

private _uid = getPlayerUID _unit;
[_unit] call FUNC(requestRedeployData);

private _body = [GVAR(hashBodies), _uid] call CBA_fnc_hashGet;
TRACE_1("Deleting old body",_body);
if !(isNull _body) then {
    [GVAR(hashBodies), _uid, objNull] call CBA_fnc_hashSet;
    deleteVehicle _body;
};
