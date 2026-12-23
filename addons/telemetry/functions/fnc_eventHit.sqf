#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a projectile hit, kind 2 from HitPart or kind 3 from HitExplosion, under the projectile's shot sequence. A hit with no target carries no selections.
    Parameter(s):
        0: Event kind <NUMBER>
        1: Projectile <OBJECT>
        2: Hit entity <OBJECT>
        3: Position ASL <ARRAY>
        4: Hit selections <ARRAY>
    Return Value:
        None
    Example:
        [2, _projectile, _hitEntity, _position, _components] call uksf_telemetry_fnc_eventHit
*/
params ["_kind", "_projectile", "_target", "_position", "_selections"];
private _targetId = "";
if (isNull _target) then {_selections = []} else {_targetId = netId _target};
if !(_selections isEqualType []) then {_selections = []};
[_kind, [_projectile getVariable [QGVAR(shotSeq), 0], _targetId, _position select 0, _position select 1, _position select 2, _selections]] call FUNC(eventEmit);
