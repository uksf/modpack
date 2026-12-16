#define PREFIX capturespec
#define COMPONENT spec
#include "\x\cba\addons\main\script_macros_common.hpp"
call compile preprocessFileLineNumbers "capturespec_uav.sqf";
if (!isServer) exitWith {};
["cap_spec_playerPos", {
    params ["_pos", "_water"];
    diag_log format ["[CAPTURESPEC] playerPos %1 %2 %3 water=%4", _pos select 0, _pos select 1, _pos select 2, _water];
}] call CBA_fnc_addEventHandler;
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
[39, ["probeNest", ["pelvis", "head"]]] call uksf_telemetry_fnc_eventEmit;

private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
_group setGroupOwner clientOwner;
private _man = _group createUnit ["B_Soldier_F", [14600, 16700, 0], [], 0, "NONE"];
_man disableAI "ALL";
_man allowDamage false;
sleep 6;
private _watchKey = _man getVariable ["uksf_telemetry_captureWatchKey", -1];
private _watched = (uksf_telemetry_captureWatched getOrDefault [_watchKey, objNull]) isEqualTo _man;
private _pending = !isNil {uksf_telemetry_capturePending get _watchKey};
diag_log format ["[CAPTURESPEC] watch active %1 pending %2", _watched, _pending];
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
_man setPosASL ((getPosASL _man) vectorAdd [3, 0, 0]);
[_man, "", _man, _man] call ace_common_fnc_setDead;
sleep 1;
deleteVehicle _man;
sleep 2;
diag_log format ["[CAPTURESPEC] watch deleted %1 pending %2", isNil {uksf_telemetry_captureWatched get _watchKey}, isNil {uksf_telemetry_capturePending get _watchKey}];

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
sleep 1;
[8, ["capSpecTraverse"]] call uksf_telemetry_fnc_eventEmit;
private _hullBefore = getDir _vehicle;
private _traverseBefore = _vehicle weaponDirection _turretWeapon;
_gunner enableAI "WEAPONAIM";
_gunner enableAI "ANIM";
private _watchPoint = _vehicle getRelPos [150, (_vehicle getRelDir ((getPosASL _vehicle) vectorAdd (_traverseBefore vectorMultiply 100))) + 120];
_gunner doWatch _watchPoint;
_vehicle lockCameraTo [AGLToASL _watchPoint, _turretPath, false];
private _traverseAfter = _traverseBefore;
private _traverseDeadline = diag_tickTime + 12;
waitUntil {
    sleep 0.2;
    _traverseAfter = _vehicle weaponDirection _turretWeapon;
    private _delta = abs (((_traverseAfter select 0) atan2 (_traverseAfter select 1)) - ((_traverseBefore select 0) atan2 (_traverseBefore select 1)));
    if (_delta > 180) then {_delta = 360 - _delta};
    _delta >= 90 || {diag_tickTime > _traverseDeadline}
};
sleep 1;
_traverseAfter = _vehicle weaponDirection _turretWeapon;
INFO_4("traverse hull %1 %2 aim %3 %4",_hullBefore,getDir _vehicle,(_traverseBefore select 0) atan2 (_traverseBefore select 1),(_traverseAfter select 0) atan2 (_traverseAfter select 1));
_gunner moveOut _vehicle;
_rider moveOut _vehicle;
sleep 1;
call compile preprocessFileLineNumbers "capturespec_twin.sqf";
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
private _east = createGroup east;
_east setVariable ["acex_headless_blacklist", true, true];
private _victim = _east createUnit ["O_Soldier_F", [0, 0, 0], [], 0, "NONE"];
_victim disableAI "PATH";
_victim disableAI "TARGET";
_victim disableAI "AUTOTARGET";
_victim setUnitPos "UP";
_victim allowDamage true;
["ace_medical_woundReceived", {
    params ["_unit", "_damages", "_shooter", "_damageType"];
    private _instigator = objNull;
    if (_shooter isEqualTo (_unit getVariable ["ace_medical_lastDamageSource", objNull])) then {
        _instigator = _unit getVariable ["ace_medical_lastInstigator", objNull];
    };
    if (!isNull _shooter && {!isNull _instigator}) then {
        diag_log format ["[CAPTURESPEC] wound %1 %2 %3 %4", netId _unit, netId _shooter, netId _instigator, _damageType];
        missionNamespace setVariable ["cap_spec_woundLogged", true];
    };
}] call CBA_fnc_addEventHandler;
_shooter disableAI "AIMINGERROR";
_shooter setSkill ["aimingAccuracy", 1];
_shooter setUnitPos "UP";
_shooter selectWeapon _weapon;
missionNamespace setVariable ["cap_spec_woundLogged", false];
private _woundDeadline = diag_tickTime + 8;
while {missionNamespace getVariable ["cap_spec_woundLogged", false] isNotEqualTo true && {diag_tickTime < _woundDeadline}} do {
    private _aim = _shooter weaponDirection _weapon;
    private _origin = getPosASL _shooter;
    _victim setPosASL [(_origin select 0) + ((_aim select 0) * 4), (_origin select 1) + ((_aim select 1) * 4), _origin select 2];
    _victim setDir (_victim getDir _shooter);
    _victim setUnitPos "UP";
    _shooter forceWeaponFire [_weapon, "Single"];
    sleep 0.45;
};
private _source = _victim getVariable ["ace_medical_lastDamageSource", objNull];
private _instigator = _victim getVariable ["ace_medical_lastInstigator", objNull];
diag_log format ["[CAPTURESPEC] woundMiss source=%1 instigator=%2 dmg=%3", if (isNull _source) then {""} else {netId _source}, if (isNull _instigator) then {""} else {netId _instigator}, damage _victim];
[_group, _vehicle] call compile preprocessFileLineNumbers "capturespec_boom.sqf";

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
missionNamespace setVariable ["cap_spec_controlReady", true, true];
private _player = objNull;
{if (isPlayer _x && {!(_x isKindOf "HeadlessClient_F")}) exitWith {_player = _x}} forEach allPlayers;
if (!isNull _player) then {
    private _feet = getPosATL _player;
    diag_log format ["[CAPTURESPEC] playerPos %1 %2 %3 water=%4", _feet select 0, _feet select 1, _feet select 2, surfaceIsWater getPosASL _player];
};
private _controlDeadline = diag_tickTime + 30;
waitUntil {sleep 0.5; (missionNamespace getVariable ["cap_spec_control", []]) param [2, ""] isEqualTo "sealed" || {diag_tickTime > _controlDeadline}};

private _hc = objNull;
{if (_x isKindOf "HeadlessClient_F") exitWith {_hc = _x}} forEach allPlayers;
if (isNull _hc) then {
    diag_log "[CAPTURESPEC] kick none";
} else {
    private _kicked = (missionNamespace getVariable ["lc_commandPassword", ""]) serverCommand (format ["#kick %1", owner _hc]);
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

diag_log format ["[CAPTURESPEC] ids man=%1 rider=%2 veh=%3", _manId, netId _rider, netId _vehicle];
diag_log format ["[CAPTURESPEC] aim %1 %2", _aimBefore, _aimAfter];
diag_log format ["[CAPTURESPEC] turret %1 %2 %3", _turretWeapon, _turretBefore, _turretAfter];
diag_log format ["[CAPTURESPEC] heading %1 %2 identity %3 %4", _relBefore, _relAfter, _identityBefore, _identityAfter];
diag_log "[CAPTURESPEC] DONE";
