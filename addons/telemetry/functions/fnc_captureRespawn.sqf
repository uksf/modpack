#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Start a new capture life for a respawned unit. Respawn copies the old unit's
        variables and event handlers, so clear them before tracking the new unit.
        A loadout baseline already written for this unit is kept, so the re-enrolment
        does not write a second identical snapshot. The corpse stays in the sampler until it rests.
    Parameter(s):
        0: Respawned unit <OBJECT>
        1: Corpse <OBJECT>
    Return Value:
        None
    Example:
        [player, _corpse] call uksf_telemetry_fnc_captureRespawn
*/
params ["_unit"];
private _loadout = _unit getVariable [QGVAR(loadout), []];
[_unit] call FUNC(captureUnwatch);
_unit setVariable [QGVAR(identity), []];
_unit setVariable [QGVAR(identityRaw), []];
_unit setVariable [QGVAR(seat), []];
_unit setVariable [QGVAR(loadout), _loadout];
[_unit] call FUNC(captureTrack);
