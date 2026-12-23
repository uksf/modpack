#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample the armed turret a mounted man occupies as kind 41, from the gunBeg and gunEnd memory points, resolved every sample so a traverse is seen; their configured names are cached per vehicle, path and weapon. Aim changes of one degree are written, and a keep-alive every five seconds.
        The turret entry lives in the man's sampler entry. It is cleared when the man has no armed turret, so a return to the same turret writes kind 41 at once.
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
private _weapon = "";
if (_path isNotEqualTo [] && {_path isNotEqualTo [-1]}) then {_weapon = _vehicle currentWeaponTurret _path};
if (_weapon isEqualTo "") exitWith {
    if ((_entry select 8) isNotEqualTo []) then {_entry set [8, []]};
    false
};
private _turretEntry = _entry select 8;
if (_turretEntry isEqualTo []) then {
    _turretEntry = [objNull, 0, -1, "", -1, [], objNull, [], "", "", ""];
    _entry set [8, _turretEntry];
};
_turretEntry set [2, GVAR(turretsGeneration)];
if !((_turretEntry select 6) isEqualTo _vehicle && {(_turretEntry select 7) isEqualTo _path} && {(_turretEntry select 8) isEqualTo _weapon}) then {
    private _config = [_vehicle, _path] call CBA_fnc_getTurret;
    _turretEntry set [6, _vehicle];
    _turretEntry set [7, +_path];
    _turretEntry set [8, _weapon];
    _turretEntry set [9, getText (_config >> "gunBeg")];
    _turretEntry set [10, getText (_config >> "gunEnd")];
};
private _begin = _vehicle selectionPosition (_turretEntry select 9);
private _end = _vehicle selectionPosition (_turretEntry select 10);
private _aim = [0, 0, 0];
if (_begin isNotEqualTo _end) then {
    _aim = (_vehicle modelToWorldWorld _end) vectorFromTo (_vehicle modelToWorldWorld _begin);
};
private _fields = [netId _vehicle, _path, netId _unit, _weapon, _aim select 0, _aim select 1, _aim select 2];
private _aimKey = if ((vectorMagnitude _aim) < 0.001) then {
    [0, 0]
} else {
    [round ((_aim select 0) atan2 (_aim select 1)), round (asin (((_aim select 2) max -1) min 1))]
};
private _compare = [netId _vehicle, _path, netId _unit, _weapon, _aimKey];
[_turretEntry, _fields, _now, _stamp, _compare, 41] call FUNC(captureSample)
