#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Record an owned shot and hand its projectile to the projectile tagger. A UAV shot also carries the controller net id and the UAV net id.
    Parameter(s):
        FiredMan event parameters
    Return Value:
        None
    Example:
        _this call uksf_telemetry_fnc_eventFired
*/
params ["_unit", "_weapon", "_muzzle", "_mode", "_ammo", "_magazine", "_projectile"];
GVAR(shotSeq) = GVAR(shotSeq) + 1;
private _seq = GVAR(shotSeq);
private _origin = if (isNull _projectile) then {getPosASL _unit} else {getPosASL _projectile};
private _velocity = if (isNull _projectile) then {[0, 0, 0]} else {velocity _projectile};
private _muzzleOut = if (_muzzle isEqualTo _weapon) then {""} else {_muzzle};
private _controller = "";
private _uav = "";
private _vehicle = vehicle _unit;
if (unitIsUAV _vehicle) then {
    _uav = netId _vehicle;
    private _role = "gunner";
    if ((_vehicle unitTurret _unit) isEqualTo [-1]) then {_role = "driver"};
    private _who = (UAVControl [_vehicle, _role]) param [0, objNull];
    if (!isNull _who) then {_controller = netId _who};
};
[1, [netId _unit, _seq, _weapon, _muzzleOut, _mode, _magazine, _ammo, _origin select 0, _origin select 1, _origin select 2, _velocity select 0, _velocity select 1, _velocity select 2, _controller, _uav]] call FUNC(eventEmit);
if !(("CfgWeapons|" + _weapon) in GVAR(captureClasses)) then {[_weapon, "CfgWeapons"] call FUNC(captureClass)};
if !(("CfgMagazines|" + _magazine) in GVAR(captureClasses)) then {[_magazine, "CfgMagazines"] call FUNC(captureClass)};
if !(("CfgAmmo|" + _ammo) in GVAR(captureClasses)) then {[_ammo, "CfgAmmo"] call FUNC(captureClass)};
if (isNull _projectile) exitWith {};
[_projectile, _seq, _ammo] call FUNC(eventProjectile);
