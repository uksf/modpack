private _hull = "B_APC_Wheeled_01_cannon_F" createVehicle [14720, 16820, 0];
_hull setDir 0;
_hull setPosATL [14720, 16820, 0];
_hull allowDamage false;
private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
_group setGroupOwner clientOwner;
private _gunner = _group createUnit ["B_Soldier_F", [14720, 16820, 0], [], 0, "NONE"];
private _commander = _group createUnit ["B_Soldier_F", [14722, 16820, 0], [], 0, "NONE"];
{_x disableAI "ALL"; _x allowDamage false} forEach [_gunner, _commander];
_gunner moveInTurret [_hull, [0]];
_commander moveInTurret [_hull, [0, 0]];
sleep 1;
private _weapon = "HMG_127";
private _seats = [[_gunner, [0], 0], [_commander, [0, 0], 90]];
{
    _x params ["_crew", "_path", "_degrees"];
    if (isNull _crew || {!(_crew in _hull)}) exitWith {};
    { _hull removeWeaponTurret [_x, _path] } forEach (_hull weaponsTurret _path);
    _hull addWeaponTurret [_weapon, _path];
    private _body = getText (([_hull, _path] call CBA_fnc_getTurret) >> "animationSourceBody");
    if (_body isNotEqualTo "") then {_hull animateSource [_body, _degrees * pi / 180]};
} forEach _seats;
sleep 1.2;
private _logged = [];
{
    _x params ["_crew", "_path"];
    if (isNull _crew || {!(_crew in _hull)}) exitWith {};
    private _cfg = [_hull, _path] call CBA_fnc_getTurret;
    private _beg = _hull selectionPosition getText (_cfg >> "gunBeg");
    private _end = _hull selectionPosition getText (_cfg >> "gunEnd");
    private _aim = [0, 0, 0];
    if (_beg isNotEqualTo _end) then {
        _aim = (_hull modelToWorldWorld _end) vectorFromTo (_hull modelToWorldWorld _beg);
    };
    _logged pushBack [str _path, _aim select 0, _aim select 1, _aim select 2, _hull currentWeaponTurret _path];
} forEach _seats;
if (count _logged == 2) then {
    diag_log format ["[CAPTURESPEC] twin %1 %2 %3 %4 %5 %6 %7 %8 %9", netId _hull, _logged select 0 select 0, _logged select 0 select 1, _logged select 0 select 2, _logged select 0 select 3, _logged select 1 select 0, _logged select 1 select 1, _logged select 1 select 2, _logged select 1 select 3];
    diag_log format ["[CAPTURESPEC] twinWeapon %1 %2", _logged select 0 select 4, _logged select 1 select 4];
};
