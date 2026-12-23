#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample a mounted man as kind 40 and the turret he occupies as kind 41. The turret is local to its gunner, so it is sampled here. Kind 41 is skipped while the turrets area is off, and its baseline, with any held anchor, is cleared when the turret was last checked before the area was last switched.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Time <NUMBER>
        2: Stamp <ARRAY>
        3: Write the pose without the change gate <BOOL> (Optional)
    Return Value:
        Whether the pose or the turret aim changed <BOOL>
    Example:
        [_entry, diag_tickTime, _stamp] call uksf_telemetry_fnc_captureMounted
*/
params ["_entry", "_now", "_stamp", ["_force", false]];
private _unit = _entry select 0;
private _vehicle = objectParent _unit;
private _relative = (getDir _unit - getDir _vehicle) mod 360;
if (_relative > 180) then {_relative = _relative - 360};
private _fields = [netId _unit, animationState _unit, stance _unit, round _relative];
if (_force) exitWith {
    [40, _fields, _stamp] call FUNC(eventEmit);
    false
};
private _changed = [_entry, _fields, _now, _stamp, _fields, 40] call FUNC(captureSample);
if ("turrets" in GVAR(disabledAreas)) exitWith {_changed};
COST_START
if (((_entry select 8) param [2, -1]) != GVAR(turretsGeneration)) then {_entry set [8, []]};
private _aimed = [_entry, _vehicle, _now, _stamp] call FUNC(captureTurret);
COST_END("turrets")
_changed || _aimed
