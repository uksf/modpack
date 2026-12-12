#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample each crewed turret at 5 Hz. Aim changes of one degree are written, and a keep-alive every five seconds.
    Parameter(s):
        0: Vehicle <OBJECT>
        1: Time <NUMBER>
        2: Stamp <ARRAY>
    Return Value:
        None
    Example:
        [_vehicle, diag_tickTime, _stamp] call uksf_telemetry_fnc_captureTurrets
*/
params ["_unit", "_now", "_stamp"];
if (_now < (_unit getVariable [QGVAR(turretDue), 0])) exitWith {};
_unit setVariable [QGVAR(turretDue), _now + 0.2];
private _entries = _unit getVariable [QGVAR(turretEntries), createHashMap];
{
    _x params ["_crew", "_role", "", "_path"];
    private _weapon = if (_path isEqualTo []) then {""} else {_unit currentWeaponTurret _path};
    if (_path isNotEqualTo [] && {_weapon isNotEqualTo ""} && {!isNull _crew} && {toLower _role in ["turret", "gunner", "commander"]}) then {
        private _key = str _path;
        private _cfg = [_unit, _path] call CBA_fnc_getTurret;
        private _beg = _unit selectionPosition getText (_cfg >> "gunBeg");
        private _end = _unit selectionPosition getText (_cfg >> "gunEnd");
        private _aim = [0, 0, 0];
        if (_beg isNotEqualTo _end) then {
            _aim = (_unit modelToWorldWorld _end) vectorFromTo (_unit modelToWorldWorld _beg);
        };
        private _fields = [netId _unit, _path, netId _crew, _weapon, _aim select 0, _aim select 1, _aim select 2];
        private _compare = str [netId _unit, _key, netId _crew, _weapon, [_aim] call FUNC(aimKey)];
        private _entry = _entries getOrDefault [_key, [objNull, 0, -1, "", -1, []]];
        [_entry, _fields, _now, _stamp, _compare, 41] call FUNC(captureSample);
        _entries set [_key, _entry];
    };
} forEach fullCrew [_unit, "", false];
_unit setVariable [QGVAR(turretEntries), _entries];
