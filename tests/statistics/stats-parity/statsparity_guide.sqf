lc_fnc_parityGuide = {
    params ["_projectile", "_target"];
    if (isNull _projectile || {isNull _target} || {!local _projectile}) exitWith {};
    private _aim = (getPosASL _target) vectorAdd [0, 0, 1.2];
    _projectile setPosASL (_aim vectorAdd [0, 6, 12]);
    [{
        params ["_args", "_handle"];
        _args params ["_projectile", "_target", "_aim"];
        if (isNull _projectile || {!alive _target}) exitWith {[_handle] call CBA_fnc_removePerFrameHandler};
        private _dir = vectorNormalized (_aim vectorDiff (getPosASL _projectile));
        _projectile setVectorDir _dir;
        _projectile setVelocity (_dir vectorMultiply 100);
    }, 0, [_projectile, _target, _aim]] call CBA_fnc_addPerFrameHandler;
};

lc_fnc_parityArmUav = {
    params ["_uav"];
    _uav addEventHandler ["Fired", {
        params ["", "", "", "", "", "", "_projectile"];
        private _target = missionNamespace getVariable ["lc_parityUavTarget", objNull];
        [_projectile, _target] call lc_fnc_parityGuide;
    }];
};

["lc_parityFire", {
    private _uav = missionNamespace getVariable ["lc_parityUav", objNull];
    if (isNull _uav || {!(_uav turretLocal [0])}) exitWith {};
    private _weapon = ((_uav weaponsTurret [0]) select {"hellfire" in toLower _x}) param [0, ""];
    if (_weapon isEqualTo "") exitWith {if (isServer) then {["parityUavSkip", "no hellfire"] call lc_fnc_log}};
    _uav fireAtTarget [missionNamespace getVariable ["lc_parityUavTarget", objNull], _weapon];
}] call CBA_fnc_addEventHandler;

[{!isNil "lc_parityUav"}, {[lc_parityUav] call lc_fnc_parityArmUav}] call CBA_fnc_waitUntilAndExecute;
