lc_fnc_parityGuide = {
    params ["_projectile", "_target"];
    if (isNull _projectile || {isNull _target}) exitWith {};
    private _infantry = _target isKindOf "CAManBase";
    private _aim = if (_infantry) then {_target modelToWorldVisualWorld (_target selectionPosition (missionNamespace getVariable ["lc_parityAimPart", "spine3"]))} else {(getPosASL _target) vectorAdd [0, 0, 1.2]};
    private _dir = vectorNormalized (_aim vectorDiff (getPosASL _projectile));
    private _pos = _aim vectorDiff (_dir vectorMultiply ([8, 20] select _infantry));
    if (local _projectile) then {
        _projectile setPosASL _pos;
        _projectile setVectorDir _dir;
        _projectile setVelocity (_dir vectorMultiply 250);
    } else {
        [_projectile, _pos] remoteExec ["setPosASL", _projectile];
        [_projectile, _dir] remoteExec ["setVectorDir", _projectile];
        [_projectile, _dir vectorMultiply 250] remoteExec ["setVelocity", _projectile];
    };
};

lc_fnc_parityArmUav = {
    params ["_uav"];
    _uav addEventHandler ["Fired", {
        params ["", "", "", "", "", "", "_projectile"];
        private _target = missionNamespace getVariable ["lc_parityUavTarget", objNull];
        [_projectile, _target] spawn lc_fnc_parityGuide;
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
