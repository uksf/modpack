#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Start a new capture life for a respawned unit. Respawn copies the old unit's
        variables and event handlers, so clear them before tracking the new unit.
    Parameter(s):
        0: Respawned unit <OBJECT>
        1: Corpse <OBJECT>
    Return Value:
        None
    Example:
        [player, _corpse] call uksf_telemetry_fnc_captureRespawn
*/
params ["_unit", "_corpse"];
[_corpse] call FUNC(captureUntrack);
[_unit] call FUNC(captureUntrack);
private _watchHandlers = _unit getVariable [QGVAR(captureWatchHandlers), []];
if (count _watchHandlers == 2) then {
    _unit removeEventHandler ["Local", _watchHandlers select 0];
    _unit removeEventHandler ["Deleted", _watchHandlers select 1];
};
_unit setVariable [QGVAR(captureWatchHandlers), []];
_unit setVariable [QGVAR(captureWatched), false];
_unit setVariable [QGVAR(identity), []];
_unit setVariable [QGVAR(seat), []];
[_unit] call FUNC(captureTrack);
