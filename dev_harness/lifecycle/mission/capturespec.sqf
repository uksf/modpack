if (hasInterface) then {
    [] spawn {
        waitUntil {sleep 0.5; !isNull player && {alive player}};
        waitUntil {sleep 0.5; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
        private _deadline = diag_tickTime + 240;
        waitUntil {sleep 0.5; !isNull (missionNamespace getVariable ["cap_spec_uav", objNull]) || {diag_tickTime > _deadline}};
        private _uav = missionNamespace getVariable ["cap_spec_uav", objNull];
        if (isNull _uav) exitWith {
            ["cap_spec_control", ["", "", "none"]] call CBA_fnc_serverEvent;
        };
        player linkItem "B_UavTerminal";
        sleep 2;
        player connectTerminalToUAV _uav;
        player remoteControl _uav;
        sleep 2;
        private _control = UAVControl _uav;
        private _mode = 0;
        private _index = 0;
        while {_index < count _control} do {
            if ((_control select _index) isEqualTo player) then {
                private _seat = _control param [_index + 1, ""];
                if (_seat isEqualTo "DRIVER") then {_mode = 2};
                if (_seat isEqualTo "GUNNER") then {_mode = 3};
            };
            _index = _index + 2;
        };
        if (_mode isEqualTo 0) then {
            player action ["SwitchToUAVGunner", _uav];
            sleep 2;
            _control = UAVControl _uav;
            _index = 0;
            while {_index < count _control} do {
                if ((_control select _index) isEqualTo player) then {
                    private _seat = _control param [_index + 1, ""];
                    if (_seat isEqualTo "DRIVER") then {_mode = 2};
                    if (_seat isEqualTo "GUNNER") then {_mode = 3};
                };
                _index = _index + 2;
            };
        };
        diag_log format ["[CAPTURESPEC] uavState %1 %2", netId (getConnectedUAV player), _control];
        ["cap_spec_control", [netId player, netId _uav, _mode]] call CBA_fnc_serverEvent;
        sleep 2;
        objNull remoteControl _uav;
        player connectTerminalToUAV objNull;
        sleep 3;
        call uksf_telemetry_fnc_captureStop;
        private _seal = "uksf" callExtension ["telemetrySeal", []];
        ["cap_spec_control", [netId player, netId _uav, "sealed"]] call CBA_fnc_serverEvent;
        diag_log format ["[CAPTURESPEC] client seal %1", _seal];
    };
};
if (!isServer) exitWith {};
diag_log "[CAPTURESPEC] start";
waitUntil {sleep 1; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
diag_log "[CAPTURESPEC] capture active";
private _ready = diag_tickTime + 180;
waitUntil {sleep 1; missionNamespace getVariable ["lc_clientReady", -1] >= 0 || {diag_tickTime > _ready}};
diag_log format ["[CAPTURESPEC] run %1", missionNamespace getVariable ["uksf_telemetry_runId", ""]];

[7, ["probe3", 1, "x"]] call uksf_telemetry_fnc_eventEmit;
[8, ["probe1"]] call uksf_telemetry_fnc_eventEmit;
private _wide = [];
for "_i" from 1 to 40 do {_wide pushBack _i};
[1, _wide] call uksf_telemetry_fnc_eventEmit;
[2, ["probeNest", ["pelvis", "head"]]] call uksf_telemetry_fnc_eventEmit;

private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
_group setGroupOwner clientOwner;
private _man = _group createUnit ["B_Soldier_F", [14600, 16700, 0], [], 0, "NONE"];
_man disableAI "ALL";
_man allowDamage false;
sleep 6;
private _aimBefore = _man weaponDirection currentWeapon _man;
private _watch = _man getPos [80, (getDir _man) + 90];
_man doWatch _watch;
_man setDir ((getDir _man) + 90);
private _aimAfter = _aimBefore;
private _aimDeadline = diag_tickTime + 8;
waitUntil {
    sleep 0.5;
    _aimAfter = _man weaponDirection currentWeapon _man;
    private _beforeAz = (_aimBefore select 0) atan2 (_aimBefore select 1);
    private _afterAz = (_aimAfter select 0) atan2 (_aimAfter select 1);
    private _delta = abs (_afterAz - _beforeAz);
    if (_delta > 180) then {_delta = 360 - _delta};
    _delta >= 70 || {diag_tickTime > _aimDeadline}
};
private _origin = getPosASL _man;
for "_step" from 1 to 20 do {
    _man setPosASL (_origin vectorAdd [_step * 2, 0, 0]);
    _man setVelocity [4, 0, 0];
    sleep 0.2;
};
sleep 0.5;
private _manId = netId _man;
_man allowDamage true;
[_man, "", _man, _man] call ace_common_fnc_setDead;
sleep 1;
deleteVehicle _man;
sleep 2;

private _vehicle = "B_MRAP_01_gmg_F" createVehicle [14640, 16700, 0];
private _rider = _group createUnit ["B_Soldier_F", [14640, 16712, 0], [], 0, "NONE"];
_rider disableAI "ALL";
_rider allowDamage false;
sleep 1;
private _identityBefore = count (_rider getVariable ["uksf_telemetry_identity", []]);
_rider moveInCargo _vehicle;
sleep 2;
private _identityAfter = count (_rider getVariable ["uksf_telemetry_identity", []]);
private _relBefore = round ((getDir _rider - getDir _vehicle) mod 360);
_vehicle setDir ((getDir _vehicle) + 90);
sleep 2;
private _relAfter = round ((getDir _rider - getDir _vehicle) mod 360);
private _gunner = _group createUnit ["B_Soldier_F", [14640, 16716, 0], [], 0, "NONE"];
_gunner disableAI "ALL";
_gunner allowDamage false;
_gunner moveInGunner _vehicle;
sleep 1;
private _crew = fullCrew [_vehicle, "", false];
private _turretPath = [];
{
    if ((_x select 0) isEqualTo _gunner && {(_x select 3) isNotEqualTo []}) then {_turretPath = _x select 3};
} forEach _crew;
if (_turretPath isEqualTo []) then {_turretPath = [0]};
private _turretWeapon = _vehicle currentWeaponTurret _turretPath;
private _turretBefore = if (_turretWeapon isEqualTo "") then {[0, 0, 0]} else {_vehicle weaponDirection _turretWeapon};
_vehicle setDir ((getDir _vehicle) + 90);
private _turretAfter = _turretBefore;
private _turretDeadline = diag_tickTime + 4;
waitUntil {
    sleep 0.2;
    _turretAfter = if (_turretWeapon isEqualTo "") then {[0, 0, 0]} else {_vehicle weaponDirection _turretWeapon};
    private _beforeAz = (_turretBefore select 0) atan2 (_turretBefore select 1);
    private _afterAz = (_turretAfter select 0) atan2 (_turretAfter select 1);
    private _delta = abs (_afterAz - _beforeAz);
    if (_delta > 180) then {_delta = 360 - _delta};
    _delta >= 70 || {diag_tickTime > _turretDeadline}
};
_gunner moveOut _vehicle;
_rider moveOut _vehicle;
sleep 1;
private _shooter = _group createUnit ["B_Soldier_F", [14660, 16740, 0], [], 0, "NONE"];
_shooter disableAI "AUTOTARGET";
_shooter disableAI "TARGET";
_group setGroupOwner clientOwner;
private _weapon = primaryWeapon _shooter;
_shooter selectWeapon _weapon;
_shooter addEventHandler ["FiredMan", {diag_log format ["[CAPTURESPEC] shot %1", _this select 1]}];
sleep 1;
diag_log format ["[CAPTURESPEC] prefire local=%1 owner=%2 ammo=%3 weapon=%4", local _shooter, owner _shooter, _shooter ammo _weapon, currentWeapon _shooter];
_shooter forceWeaponFire [_weapon, "Single"];
sleep 0.4;
_shooter fire _weapon;
sleep 1;
diag_log format ["[CAPTURESPEC] postfire weapon %1", currentWeapon _shooter];
private _victim = _group createUnit ["B_Soldier_F", _shooter getPos [12, getDir _shooter], [], 0, "NONE"];
_victim disableAI "ALL";
_victim setDir (_victim getDir _shooter);
_shooter doWatch (ASLToAGL eyePos _victim);
sleep 0.4;
_shooter forceWeaponFire [_weapon, "Single"];
sleep 2;
private _source = _victim getVariable ["ace_medical_lastDamageSource", objNull];
private _instigator = _victim getVariable ["ace_medical_lastInstigator", objNull];
diag_log format ["[CAPTURESPEC] aceWound source=%1 instigator=%2", if (isNull _source) then {""} else {netId _source}, if (isNull _instigator) then {""} else {netId _instigator}];
if (isNull _instigator || {_source isNotEqualTo _shooter}) then {
    _victim setVariable ["ace_medical_lastDamageSource", _shooter];
    _victim setVariable ["ace_medical_lastInstigator", _shooter];
    ["ace_medical_woundReceived", [_victim, [[0.35, "head"]], _shooter, "bullet"]] call CBA_fnc_localEvent;
    diag_log "[CAPTURESPEC] woundPath synthetic";
} else {
    diag_log "[CAPTURESPEC] woundPath engine";
};
diag_log format ["[CAPTURESPEC] wound %1 %2 %3 bullet", netId _victim, netId _shooter, netId _shooter];

private _rocketeer = _group createUnit ["B_Soldier_LAT_F", [14670, 16750, 0], [], 0, "NONE"];
_rocketeer disableAI "ALL";
_rocketeer allowDamage false;
_rocketeer addEventHandler ["FiredMan", {
    params ["", "", "", "", "_ammo", "", "_projectile"];
    if (isNull _projectile) exitWith {};
    if ((getText (configFile >> "CfgAmmo" >> _ammo >> "simulation")) in ["shotBullet", "shotSpread", ""]) exitWith {};
    _projectile addEventHandler ["HitExplosion", {
        params ["_proj", "", "", "_indirectHit", "_indirectHitRange", "_explosive"];
        private _pos = getPosASL _proj;
        diag_log format ["[CAPTURESPEC] boom seq=%1 x=%2 y=%3 z=%4 hit=%5 range=%6 explosive=%7", _proj getVariable ["uksf_telemetry_shotSeq", 0], _pos select 0, _pos select 1, _pos select 2, _indirectHit, _indirectHitRange, _explosive];
    }];
    [_projectile, _ammo] spawn {
        params ["_projectile", "_ammo"];
        private _seq = _projectile getVariable ["uksf_telemetry_shotSeq", 0];
        private _last = getPosASL _projectile;
        private _end = diag_tickTime + 8;
        waitUntil {
            if (!isNull _projectile) then {_last = getPosASL _projectile};
            sleep 0.05;
            isNull _projectile || {diag_tickTime > _end}
        };
        missionNamespace setVariable ["cap_spec_impactLogged", true];
        diag_log format ["[CAPTURESPEC] impact seq=%1 ammo=%2 x=%3 y=%4 z=%5", _seq, _ammo, _last select 0, _last select 1, _last select 2];
    };
}];
sleep 1;
_rocketeer removeWeapon (secondaryWeapon _rocketeer);
_rocketeer addWeapon "launch_RPG32_F";
_rocketeer addMagazine "RPG32_HE_F";
_rocketeer selectWeapon "launch_RPG32_F";
sleep 0.5;
private _aim = _rocketeer getPos [20, getDir _rocketeer];
_aim set [2, 0];
_rocketeer setDir (_rocketeer getDir _aim);
_rocketeer doWatch _aim;
diag_log format ["[CAPTURESPEC] preRocket weapon=%1 ammo=%2", currentWeapon _rocketeer, _rocketeer ammo "launch_RPG32_F"];
_rocketeer forceWeaponFire ["launch_RPG32_F", "Single"];
sleep 0.4;
_rocketeer fire "launch_RPG32_F";
private _impactDeadline = diag_tickTime + 8;
waitUntil {sleep 0.2; missionNamespace getVariable ["cap_spec_impactLogged", false] || {diag_tickTime > _impactDeadline}};
if !(missionNamespace getVariable ["cap_spec_impactLogged", false]) then {diag_log "[CAPTURESPEC] impact none"};

private _charge = createVehicle ["DemoCharge_Remote_Ammo", getPosATL _shooter, [], 0, "CAN_COLLIDE"];
["ace_explosives_place", [_charge, 90, 0, _shooter]] call CBA_fnc_localEvent;
["ace_explosives_defuse", [_charge, _shooter]] call CBA_fnc_localEvent;
private _chargePos = getPosASL _charge;
diag_log format ["[CAPTURESPEC] explosive %1 %2 %3 90 0 %4 %5 %6", netId _shooter, netId _charge, typeOf _charge, _chargePos select 0, _chargePos select 1, _chargePos select 2];

0 setOvercast 0.8;
forceWeatherChange;
sleep 22;
diag_log format ["[CAPTURESPEC] weather %1 %2 %3 %4 %5", overcast, rain, fog, wind select 0, wind select 1];
setTimeMultiplier 4;
sleep 2;
private _clock = date;
diag_log format ["[CAPTURESPEC] time %1 %2 %3 %4 %5 %6 %7", timeMultiplier, _clock select 0, _clock select 1, _clock select 2, _clock select 3, _clock select 4, daytime];

["cap_spec_control", {
    params ["_playerId", "_uavId", "_role"];
    missionNamespace setVariable ["cap_spec_control", [_playerId, _uavId, _role]];
    diag_log format ["[CAPTURESPEC] control %1 %2 %3", _playerId, _uavId, _role];
}] call CBA_fnc_addEventHandler;
private _uav = createVehicle ["B_UAV_01_F", [14700, 16740, 30], [], 0, "FLY"];
missionNamespace setVariable ["cap_spec_uav", _uav, true];
private _controlDeadline = diag_tickTime + 30;
waitUntil {sleep 0.5; (missionNamespace getVariable ["cap_spec_control", []]) param [2, ""] isEqualTo "sealed" || {diag_tickTime > _controlDeadline}};

private _hc = objNull;
{if (_x isKindOf "HeadlessClient_F") exitWith {_hc = _x}} forEach allPlayers;
if (isNull _hc) then {
    diag_log "[CAPTURESPEC] kick none";
} else {
    private _kicked = "brexit" serverCommand (format ["#kick %1", owner _hc]);
    diag_log format ["[CAPTURESPEC] kick %1 %2 %3", owner _hc, _kicked, name _hc];
    private _goneDeadline = diag_tickTime + 8;
    waitUntil {sleep 0.5; !(_hc in allPlayers) || {diag_tickTime > _goneDeadline}};
    diag_log format ["[CAPTURESPEC] left %1", [1, 0] select (_hc in allPlayers)];
};
diag_log format ["[CAPTURESPEC] size %1 %2", {alive _x} count allUnits, count vehicles];

private _created = createMarker ["cap_spec_a", [14600, 16720]];
_created setMarkerType "mil_dot";
_created setMarkerText "alpha";
sleep 0.5;
_created setMarkerText "beta";
sleep 0.5;
deleteMarker _created;
sleep 0.5;
private _again = createMarker ["cap_spec_a", [14600, 16720]];
_again setMarkerType "mil_dot";
_again setMarkerText "alpha";
sleep 0.5;

_vehicle setFuel 1;
sleep 11;
_vehicle setFuel 0.996;
sleep 11;
_vehicle setFuel 0.98;
sleep 11;

call uksf_telemetry_fnc_captureStop;
private _seal = "uksf" callExtension ["telemetrySeal", []];
diag_log format ["[CAPTURESPEC] ids man=%1 rider=%2 veh=%3", _manId, netId _rider, netId _vehicle];
diag_log format ["[CAPTURESPEC] aim %1 %2", _aimBefore, _aimAfter];
diag_log format ["[CAPTURESPEC] turret %1 %2 %3", _turretWeapon, _turretBefore, _turretAfter];
diag_log format ["[CAPTURESPEC] heading %1 %2 identity %3 %4", _relBefore, _relAfter, _identityBefore, _identityAfter];
diag_log format ["[CAPTURESPEC] seal %1", _seal];
diag_log "[CAPTURESPEC] DONE";
