#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample the armed turret a mounted man occupies as kind 41, from the gunBeg and gunEnd memory points. Aim changes of one degree are written, and a keep-alive every five seconds.
        The turret entry lives in the man's sampler entry.
    Parameter(s):
        0: Sampler entry of the man <ARRAY>
        1: Vehicle <OBJECT>
        2: Time <NUMBER>
        3: Stamp <ARRAY>
    Return Value:
        Whether the turret aim changed <BOOL>
    Example:
        [_entry, vehicle player, diag_tickTime, _stamp] call uksf_telemetry_fnc_captureTurret
*/
params ["_entry", "_vehicle", "_now", "_stamp"];
private _unit = _entry select 0;
private _path = _vehicle unitTurret _unit;
if (_path isEqualTo [] || {_path isEqualTo [-1]}) exitWith {false};
private _weapon = _vehicle currentWeaponTurret _path;
if (_weapon isEqualTo "") exitWith {false};
private _config = [_vehicle, _path] call CBA_fnc_getTurret;
private _begin = _vehicle selectionPosition getText (_config >> "gunBeg");
private _end = _vehicle selectionPosition getText (_config >> "gunEnd");
private _aim = [0, 0, 0];
if (_begin isNotEqualTo _end) then {
    _aim = (_vehicle modelToWorldWorld _end) vectorFromTo (_vehicle modelToWorldWorld _begin);
};
private _turretEntry = _entry select 8;
if (_turretEntry isEqualTo []) then {
    _turretEntry = [objNull, 0, -1, "", -1, []];
    _entry set [8, _turretEntry];
};
private _fields = [netId _vehicle, _path, netId _unit, _weapon, _aim select 0, _aim select 1, _aim select 2];
private _compare = str [netId _vehicle, _path, netId _unit, _weapon, [_aim] call FUNC(aimKey)];
[_turretEntry, _fields, _now, _stamp, _compare, 41] call FUNC(captureSample)
