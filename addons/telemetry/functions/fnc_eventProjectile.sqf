#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Tag a projectile with its shot sequence and attach the hit handlers. Global teardown removes those handlers. A paused producer does not attach them, so a submunition born during the pause gets none. A submunition spawned while capture is running gets the same sequence and handlers, so cluster, airburst and penetrator hits stay attributed. Only projectiles that are not bullets or pellets get a sampled path, and that decision is cached per ammo class. No path is tracked while the paths area is off. That switch does not remove the hit handlers. The path entry stores the last written position so a settled chemlight, smoke shell or mine is not written again.
    Parameter(s):
        0: Projectile <OBJECT>
        1: Shot sequence <NUMBER>
        2: Ammo class <STRING>
    Return Value:
        None
    Example:
        [_projectile, 4, "R_PG32V_F"] call uksf_telemetry_fnc_eventProjectile
*/
params ["_projectile", "_seq", "_ammo"];
if (isNull _projectile || {!GVAR(captureActive)} || {GVAR(capturePaused)} || {(_projectile getVariable [QGVAR(projectileHandlers), []]) isNotEqualTo []}) exitWith {};
_projectile setVariable [QGVAR(shotSeq), _seq];
private _hit = _projectile addEventHandler ["HitPart", {
    params ["_projectile", "_hitEntity", "", "_position", "", "", "_components"];
    [2, _projectile, _hitEntity, _position, _components] call FUNC(eventHit);
}];
private _boom = _projectile addEventHandler ["HitExplosion", {
    params ["_projectile", "_hitEntity", "", "_hitSelections"];
    private _position = getPosASL _projectile;
    if (_hitSelections isEqualType [] && {count _hitSelections > 0} && {(_hitSelections select 0) isEqualType []} && {count (_hitSelections select 0) > 0}) then {
        _position = _hitSelections select 0 select 0;
    };
    [3, _projectile, _hitEntity, _position, _hitSelections] call FUNC(eventHit);
}];
private _sub = _projectile addEventHandler ["SubmunitionCreated", {
    params ["_projectile", "_submunition"];
    [_submunition, _projectile getVariable [QGVAR(shotSeq), 0], typeOf _submunition] call FUNC(eventProjectile);
}];
_projectile setVariable [QGVAR(projectileHandlers), [_hit, _boom, _sub]];
GVAR(captureProjectileHandlers) pushBack _projectile;
if ("paths" in GVAR(disabledAreas)) exitWith {};
COST_START
private _tracked = GVAR(captureAmmoTracked) getOrDefault [_ammo, -1];
if (_tracked < 0) then {
    private _simulation = getText (configFile >> "CfgAmmo" >> _ammo >> "simulation");
    _tracked = parseNumber !(_simulation in ["", "shotBullet", "shotSpread"]);
    GVAR(captureAmmoTracked) set [_ammo, _tracked];
};
if (_tracked != 0) then {
    if (GVAR(captureProjectiles) isEqualTo []) then {GVAR(captureProjectilesDue) = 0};
    GVAR(captureProjectiles) pushBack [_projectile, _seq, []];
};
COST_END("paths")
