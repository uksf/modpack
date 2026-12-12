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
private _leftUnit = createVehicle ["B_Soldier_F", [14710, 16810, 0], [], 0, "NONE"];
private _rightUnit = createVehicle ["B_Soldier_F", [14730, 16810, 0], [], 0, "NONE"];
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
_vehicle selectWeaponTurret [[1], "LMG_Minigun_Transport"];
_vehicle selectWeaponTurret [[2], "LMG_Minigun_Transport"];
_vehicle animateSource ["mainTurret", 90 * deg];
_vehicle animateSource ["mainTurret2", -90 * deg];
sleep 1;
private _logged = [];
{
    private _path = _x;
    private _aim = [_vehicle, _path] call UKSF_capture_fnc_captureTurretAim;
    if (count _aim == 3) then {
        _logged pushBack [_path, currentWeaponTurret [_vehicle, _path], _aim];
    };
} forEach [[1], [2]];
if (count _logged == 2) then {
    diag_log format ["[CAPTURESPEC] twin %1 %2 %3 %4 %5 %6 %7 %8 %9 %10", netId _vehicle, _logged select 0 select 0, _logged select 0 select 2 select 0, _logged select 0 select 2 select 1, _logged select 0 select 2 select 2, _logged select 1 select 0, _logged select 1 select 2 select 0, _logged select 1 select 2 select 1, _logged select 1 select 2 select 2, vectorMagnitude (_logged select 0 select 2) + vectorMagnitude (_logged select 1 select 2)];
    diag_log format ["[CAPTURESPEC] twinWeapon %1 %2", _logged select 0 select 1, _logged select 1 select 1];
};
deleteVehicle _leftUnit;
deleteVehicle _rightUnit;
deleteVehicle _vehicle;
