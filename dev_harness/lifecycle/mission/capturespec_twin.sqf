/*
    Author: UKSF

    Description:
    Two occupied door guns of the same class, aimed apart, hull fixed.
    The Ghosthawk door guns have distinct muzzle memory points, so a path
    query can disagree while a shared weapon class cannot.

    Parameters:
    None.

    Return value:
    None.

    Example:
    call compile preprocessFileLineNumbers "capturespec_twin.sqf";
*/

private _vehicle = createVehicle ["B_Heli_Transport_01_F", [14720, 16820, 0], [], 0, "NONE"];
_vehicle setDir 0;
_vehicle setPosATL [14720, 16820, 0];
_vehicle setVelocity [0, 0, 0];
_vehicle allowDamage false;
private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
private _leftUnit = _group createUnit ["B_Soldier_F", [14710, 16810, 0], [], 0, "NONE"];
private _rightUnit = _group createUnit ["B_Soldier_F", [14730, 16810, 0], [], 0, "NONE"];
{_x disableAI "ALL"; _x allowDamage false} forEach [_leftUnit, _rightUnit];
_leftUnit moveInTurret [_vehicle, [1]];
_rightUnit moveInTurret [_vehicle, [2]];
{
    _vehicle removeWeaponTurret [_x, [1]];
    _vehicle removeWeaponTurret [_x, [2]];
} forEach ["LMG_Minigun_Transport", "LMG_Minigun_Transport2"];
{
    _vehicle addWeaponTurret ["LMG_Minigun_Transport", _x];
    _vehicle addMagazineTurret ["2000Rnd_762x51_Belt_T_Red", _x];
} forEach [[1], [2]];
_vehicle selectWeaponTurret ["LMG_Minigun_Transport", [1]];
_vehicle selectWeaponTurret ["LMG_Minigun_Transport", [2]];
private _logged = [];
private _previous = [];
private _stableSince = diag_tickTime;
private _deadline = diag_tickTime + 30;
waitUntil {
    sleep 0.2;
    _logged = [];
    {
        private _path = _x;
        private _cfg = [_vehicle, _path] call CBA_fnc_getTurret;
        private _beg = _vehicle selectionPosition getText (_cfg >> "gunBeg");
        private _end = _vehicle selectionPosition getText (_cfg >> "gunEnd");
        private _aim = if (_beg isEqualTo _end) then {[0, 0, 0]} else {(_vehicle modelToWorldWorld _end) vectorFromTo (_vehicle modelToWorldWorld _beg)};
        _logged pushBack [_path, _vehicle currentWeaponTurret _path, _aim];
    } forEach [[1], [2]];
    private _aims = _logged apply {_x#2};
    if (count _previous != 2 || {(_aims#0 vectorDistance (_previous#0)) > 0.02} || {(_aims#1 vectorDistance (_previous#1)) > 0.02} || {vectorMagnitude (_aims#0) < 0.5} || {vectorMagnitude (_aims#1) < 0.5}) then {
        _stableSince = diag_tickTime;
        _previous = _aims;
    };
    diag_tickTime - _stableSince >= 2 || {diag_tickTime >= _deadline}
};
diag_log format ["[CAPTURESPEC] twinStable %1", diag_tickTime - _stableSince >= 2];
if (count _logged == 2) then {
    diag_log format ["[CAPTURESPEC] twin %1 %2 %3 %4 %5 %6 %7 %8 %9", netId _vehicle, _logged select 0 select 0, _logged select 0 select 2 select 0, _logged select 0 select 2 select 1, _logged select 0 select 2 select 2, _logged select 1 select 0, _logged select 1 select 2 select 0, _logged select 1 select 2 select 1, _logged select 1 select 2 select 2];
    diag_log format ["[CAPTURESPEC] twinCrew %1", fullCrew [_vehicle, "", false] apply {[ _x select 1, _x select 3, _vehicle currentWeaponTurret (_x select 3) ]}];
    diag_log format ["[CAPTURESPEC] twinWeapon %1 %2", _logged select 0 select 1, _logged select 1 select 1];
};
deleteVehicle _leftUnit;
deleteVehicle _rightUnit;
deleteVehicle _vehicle;
