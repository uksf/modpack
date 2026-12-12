#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample a mounted man as kind 40 and emit kind 9 when the seat changes.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Time <NUMBER>
        2: Stamp <ARRAY>
        3: Force the sample <BOOL>
    Return Value:
        None
    Example:
        [_entry, diag_tickTime, _stamp, false] call uksf_telemetry_fnc_captureMounted
*/
params ["_entry", "_now", "_stamp", ["_force", false]];
private _unit = _entry select 0;
private _vehicle = objectParent _unit;
if (isNull _vehicle) exitWith {[_unit] call FUNC(captureMove)};
[_unit] call FUNC(captureIdentity);
[_unit] call FUNC(captureSeat);
private _relative = (getDir _unit - getDir _vehicle) mod 360;
if (_relative > 180) then {_relative = _relative - 360};
private _fields = [netId _unit, animationState _unit, stance _unit, round _relative];
if (_force) exitWith {
    [40, _fields, _stamp] call FUNC(eventEmit);
    _entry set [3, str _fields];
    _entry set [4, _now];
    _entry set [5, []];
};
[_entry, _fields, _now, _stamp, str _fields, 40] call FUNC(captureSample);
