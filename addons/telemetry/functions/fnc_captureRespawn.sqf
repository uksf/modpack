#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Start a new capture life for a respawned unit. Respawn copies the old unit's
        variables and event handlers, so clear them before tracking the new unit.
        EntityCreated runs first in the same frame. When it already enrolled this unit under its own watch key, that enrolment wrote the new life's first loadout snapshot and nothing is done here. Otherwise this re-enrolment writes it. The corpse stays in the sampler until it rests.
    Parameter(s):
        0: Respawned unit <OBJECT>
        1: Corpse <OBJECT>
    Return Value:
        None
    Example:
        [player, _corpse] call uksf_telemetry_fnc_captureRespawn
*/
params ["_unit"];
if ((_unit getVariable [QGVAR(captureSerial), -1]) >= 0 && {(GVAR(captureWatched) getOrDefault [_unit getVariable [QGVAR(captureWatchKey), -1], objNull]) isEqualTo _unit}) exitWith {};
[_unit] call FUNC(captureUnwatch);
_unit setVariable [QGVAR(identity), []];
_unit setVariable [QGVAR(identityRaw), []];
_unit setVariable [QGVAR(seat), []];
[_unit] call FUNC(captureTrack);
