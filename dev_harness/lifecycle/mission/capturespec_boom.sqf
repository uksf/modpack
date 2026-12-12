params ["_group", "_vehicle"];
private _east = createGroup east;
_east setVariable ["acex_headless_blacklist", true, true];
private _wall = createVehicle ["Land_CncWall4_F", [14820, 16850, 0], [], 0, "CAN_COLLIDE"];
_wall setPosATL [14820, 16850, 0];
private _target = _east createUnit ["O_Soldier_F", [14820, 16844, 0], [], 0, "NONE"];
_target disableAI "PATH";
_target disableAI "TARGET";
_target disableAI "AUTOTARGET";
_target setUnitPos "UP";
_target allowDamage true;
missionNamespace setVariable ["cap_spec_boomTarget", _target];
diag_log format ["[CAPTURESPEC] boomTarget %1 wall=%2", netId _target, typeOf _wall];
private _arm = {
    params ["_unit"];
    _unit addEventHandler ["FiredMan", {
        params ["", "", "", "", "_ammo", "", "_projectile"];
        if (isNull _projectile) exitWith {};
        private _simulation = getText (configFile >> "CfgAmmo" >> _ammo >> "simulation");
        if (_simulation in ["shotBullet", "shotSpread", ""]) exitWith {};
        diag_log format ["[CAPTURESPEC] proj ammo=%1 sim=%2", _ammo, _simulation];
        private _mark = missionNamespace getVariable ["cap_spec_boomTarget", objNull];
        if (!isNull _mark) then {
            private _aim = (getPosASL _mark) vectorAdd [0, 0, 1.2];
            private _from = _aim vectorAdd [0, -12, 0.4];
            private _dir = vectorNormalized (_aim vectorDiff _from);
            _projectile setPosASL _from;
            _projectile setVectorDirAndUp [_dir, [0, 0, 1]];
            _projectile setVelocity (_dir vectorMultiply 40);
        };
        _projectile addEventHandler ["HitExplosion", {
            params ["_proj", "_hitEntity", "", "_hitSelections"];
            private _pos = getPosASL _proj;
            if (_hitSelections isEqualType [] && {count _hitSelections > 0} && {(_hitSelections select 0) isEqualType []} && {count (_hitSelections select 0) > 0}) then {
                _pos = (_hitSelections select 0) select 0;
            };
            private _targetId = if (isNull _hitEntity) then {"none"} else {netId _hitEntity};
            private _count = if (_hitSelections isEqualType []) then {count _hitSelections} else {-1};
            diag_log format ["[CAPTURESPEC] boom seq=%1 target=%2 x=%3 y=%4 z=%5 nsel=%6", _proj getVariable ["uksf_telemetry_shotSeq", 0], _targetId, _pos select 0, _pos select 1, _pos select 2, _count];
        }];
        _projectile addEventHandler ["Explode", {
            params ["_proj", "_pos"];
            diag_log format ["[CAPTURESPEC] explode seq=%1 x=%2 y=%3 z=%4", _proj getVariable ["uksf_telemetry_shotSeq", 0], _pos select 0, _pos select 1, _pos select 2];
        }];
        [_projectile] spawn {
            params ["_projectile"];
            private _seq = _projectile getVariable ["uksf_telemetry_shotSeq", 0];
            sleep 0.45;
            if (!isNull _projectile) then {
                private _mark = missionNamespace getVariable ["cap_spec_boomTarget", objNull];
                if (!isNull _mark) then {
                    private _aim = (getPosASL _mark) vectorAdd [0, 0, 1.2];
                    private _from = getPosASL _projectile;
                    private _dir = vectorNormalized (_aim vectorDiff _from);
                    _projectile setPosASL (_aim vectorDiff (_dir vectorMultiply 8));
                    _projectile setVectorDir _dir;
                    _projectile setVelocity (_dir vectorMultiply 80);
                };
            };
            private _last = if (isNull _projectile) then {[0, 0, 0]} else {getPosASL _projectile};
            private _end = diag_tickTime + 8;
            waitUntil {
                if (!isNull _projectile) then {_last = getPosASL _projectile};
                sleep 0.05;
                isNull _projectile || {diag_tickTime > _end}
            };
            missionNamespace setVariable ["cap_spec_impactLogged", true];
            diag_log format ["[CAPTURESPEC] impact seq=%1 x=%2 y=%3 z=%4", _seq, _last select 0, _last select 1, _last select 2];
        };
    }];
};
private _shooter = _group createUnit ["B_Soldier_LAT_F", [14820, 16770, 0], [], 0, "NONE"];
_shooter disableAI "ALL";
_shooter allowDamage false;
[_shooter] call _arm;
private _loads = [
    ["launch_RPG32_F", "launch_RPG32_F", "RPG32_HE_F", "Single"],
    ["launch_RPG32_F", "launch_RPG32_F", "RPG32_F", "Single"],
    ["launch_RPG7_F", "launch_RPG7_F", "RPG7_F", "Single"],
    ["launch_MRAWS_olive_F", "launch_MRAWS_olive_F", "MRAWS_HE_F", "Single"],
    ["launch_NLAW_F", "launch_NLAW_F", "NLAW_F", "Single"],
    ["arifle_MX_GL_F", "EGLM", "1Rnd_HE_Grenade_shell", "Single"]
];
private _loaded = [];
{
    if (_loaded isEqualTo []) then {
        _x params ["_weapon", "_muzzle", "_magazine", "_mode"];
        if (isClass (configFile >> "CfgWeapons" >> _weapon) && {isClass (configFile >> "CfgMagazines" >> _magazine)}) then {
            _shooter addWeapon _weapon;
            _shooter addMagazine _magazine;
            _shooter selectWeapon _muzzle;
            sleep 0.15;
            private _ammo = _shooter ammo _muzzle;
            diag_log format ["[CAPTURESPEC] load %1 %2 ammo=%3 current=%4", _weapon, _magazine, _ammo, currentWeapon _shooter];
            if (_ammo > 0) then {_loaded = [_muzzle, _mode]};
        };
    };
} forEach _loads;
if (_loaded isEqualTo []) then {
    private _secondary = secondaryWeapon _shooter;
    if (_secondary != "") then {
        _shooter selectWeapon _secondary;
        sleep 0.2;
        diag_log format ["[CAPTURESPEC] load existing %1 ammo=%2", _secondary, _shooter ammo _secondary];
        if (_shooter ammo _secondary > 0) then {_loaded = [_secondary, "Single"]};
    };
};
if (_loaded isNotEqualTo []) then {
    _shooter setDir (_shooter getDir _target);
    _shooter doWatch ((getPosATL _target) vectorAdd [0, 0, 1]);
    sleep 0.3;
    _shooter forceWeaponFire _loaded;
    sleep 0.2;
    if (_shooter ammo (_loaded select 0) > 0) then {_shooter fire (_loaded select 0)};
} else {
    private _gunner = _group createUnit ["B_Soldier_F", [14640, 16720, 0], [], 0, "NONE"];
    _gunner disableAI "ALL";
    _gunner allowDamage false;
    [_gunner] call _arm;
    _gunner moveInGunner _vehicle;
    sleep 1;
    private _path = [0];
    {
        if ((_x select 0) isEqualTo _gunner && {(_x select 3) isNotEqualTo []}) then {_path = _x select 3};
    } forEach fullCrew [_vehicle, "", false];
    private _state = weaponState [_vehicle, _path];
    diag_log format ["[CAPTURESPEC] gmg seated=%1 state=%2", assignedVehicleRole _gunner, _state];
    if ((_state param [4, 0]) > 0) then {
        _gunner forceWeaponFire [_state select 1, _state select 2];
        sleep 0.3;
        if !(missionNamespace getVariable ["cap_spec_impactLogged", false]) then {
            _vehicle forceWeaponFire [_state select 1, _state select 2, _path];
        };
    };
};
private _impactDeadline = diag_tickTime + 12;
waitUntil {sleep 0.2; missionNamespace getVariable ["cap_spec_impactLogged", false] || {diag_tickTime > _impactDeadline}};
if !(missionNamespace getVariable ["cap_spec_impactLogged", false]) then {diag_log "[CAPTURESPEC] impact none"};
