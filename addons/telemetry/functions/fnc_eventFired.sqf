#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Record an owned unit's shot and attach projectile hit handlers.
    Parameter(s):
        FiredMan event parameters
    Return Value:
        None
    Example:
        _this call uksf_telemetry_fnc_eventFired
*/
params ["_unit", "_weapon", "_muzzle", "_mode", "_ammo", "_magazine", "_projectile"];
private _position = getPosASL _unit;
[1, [netId _unit, _weapon, _muzzle, _mode, _ammo, _magazine, netId _projectile, _position select 0, _position select 1, _position select 2]] call FUNC(eventEmit);
if (isNull _projectile) exitWith {};
private _hitPartHandler = _projectile addEventHandler ["HitPart", {
    params ["_projectile", "_target", "_shooter", "_position"];
    [2, [netId _projectile, netId _target, netId _shooter, _position select 0, _position select 1, _position select 2]] call FUNC(eventEmit);
}];
private _explosionHandler = _projectile addEventHandler ["HitExplosion", {
    params ["_projectile", "_target", "_shooter"];
    [3, [netId _projectile, netId _target, netId _shooter]] call FUNC(eventEmit);
}];
GVAR(captureProjectiles) pushBack [_projectile, _hitPartHandler, _explosionHandler];
