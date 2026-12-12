#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Record an owned shot, tag the projectile, and attach hit handlers.
    Parameter(s):
        FiredMan event parameters
    Return Value:
        None
    Example:
        _this call uksf_telemetry_fnc_eventFired
*/
params ["_unit", "_weapon", "_muzzle", "_mode", "_ammo", "_magazine", "_projectile"];
if (isNil QGVAR(shotSeq)) then {GVAR(shotSeq) = 0};
GVAR(shotSeq) = GVAR(shotSeq) + 1;
private _seq = GVAR(shotSeq);
private _origin = if (isNull _projectile) then {getPosASL _unit} else {getPosASL _projectile};
private _velocity = if (isNull _projectile) then {[0, 0, 0]} else {velocity _projectile};
private _muzzleOut = if (_muzzle isEqualTo _weapon) then {""} else {_muzzle};
private _controller = "";
private _vehicle = vehicle _unit;
if (unitIsUAV _vehicle) then {
    private _role = "gunner";
    if ((_vehicle unitTurret _unit) isEqualTo [-1]) then {_role = "driver"};
    private _who = (UAVControl [_vehicle, _role]) param [0, objNull];
    if (!isNull _who) then {_controller = netId _who};
};
[1, [netId _unit, _seq, _weapon, _muzzleOut, _mode, _magazine, _ammo, _origin select 0, _origin select 1, _origin select 2, _velocity select 0, _velocity select 1, _velocity select 2, _controller]] call FUNC(eventEmit);
[_weapon, "CfgWeapons"] call FUNC(captureClass);
[_magazine, "CfgMagazines"] call FUNC(captureClass);
[_ammo, "CfgAmmo"] call FUNC(captureClass);
if (isNull _projectile) exitWith {};
_projectile setVariable [QGVAR(shotSeq), _seq];
private _hitPart = _projectile addEventHandler ["HitPart", {[_this] call FUNC(eventHit)}];
private _explosion = _projectile addEventHandler ["HitExplosion", {
    params ["_projectile", "_hitEntity", "", "_hitSelections"];
    private _seq = _projectile getVariable [QGVAR(shotSeq), 0];
    private _position = getPosASL _projectile;
    if (_hitSelections isEqualType [] && {count _hitSelections > 0} && {(_hitSelections select 0) isEqualType []} && {count (_hitSelections select 0) > 0}) then {
        _position = _hitSelections select 0 select 0;
    };
    if !(_hitSelections isEqualType []) then {_hitSelections = []};
    private _targetId = if (isNull _hitEntity) then {""} else {netId _hitEntity};
    [3, [_seq, _targetId, _position select 0, _position select 1, _position select 2, _hitSelections]] call FUNC(eventEmit);
}];
private _simulation = getText (configFile >> "CfgAmmo" >> _ammo >> "simulation");
private _track = _simulation isNotEqualTo "" && {_simulation isNotEqualTo "shotBullet"} && {_simulation isNotEqualTo "shotSpread"};
GVAR(captureProjectiles) pushBack [_projectile, _hitPart, _explosion, _seq, diag_tickTime, _track];
