#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Whether a player unit has entered play. A unit enters play when it
        respawns. In a mission that does not respawn on start
        (respawnOnStart 0 or -1, and 0 when the mission does not set it) a
        unit is in play from the start, because it never waits on the
        respawn screen.

    Parameter(s):
        0: Unit <OBJECT>

    Return Value:
        In play <BOOL>

    Example:
        [_unit] call uksf_persistence_fnc_inPlay
*/
params ["_unit"];

_unit getVariable [QGVAR(inPlay), false] || {getMissionConfigValue ["respawnOnStart", 0] < 1}
