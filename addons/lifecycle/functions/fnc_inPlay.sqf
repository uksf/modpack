#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Whether a player unit is in play: its UID holds an admitted play
        decision and the unit has entered play. A unit enters play when it
        respawns. In a mission that does not respawn on start
        (respawnOnStart 0 or -1, and 0 when the mission does not set it) a
        unit is in play from the start, because it never waits on the
        respawn screen. Persistence stores a player only while this holds.

    Parameter(s):
        0: Unit <OBJECT>
        1: Player UID <STRING>

    Return Value:
        In play <BOOL>

    Example:
        [_unit, "76561198000000000"] call uksf_lifecycle_fnc_inPlay
*/
params ["_unit", "_uid"];

((GVAR(admissions) getOrDefault [_uid, []]) param [1, false])
&& {_unit getVariable [QGVAR(inPlay), false] || {getMissionConfigValue ["respawnOnStart", 0] < 1}}
