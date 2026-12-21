#define PREFIX lc
#define COMPONENT handoff
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
waitUntil {sleep 0.5; (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) && {!isNil "lc_hcOwner"}};
private _targetGroup = createGroup east;
lc_handoffTarget = _targetGroup createUnit ["O_Soldier_F", [3200, 3210, 0], [], 0, "NONE"];
{lc_handoffTarget disableAI _x} forEach ["AUTOTARGET", "TARGET", "MOVE"];
["lc_handoffSpawn", {
    params ["_shooter", "_casualty"];
    lc_handoffShooter = _shooter;
    lc_handoffCasualty = _casualty;
}] call CBA_fnc_addEventHandler;
[{
    private _group = createGroup west;
    _group setVariable ["acex_headless_blacklist", true, true];
    _group setCombatMode "BLUE";
    private _shooter = _group createUnit ["B_Soldier_F", [3200, 3200, 0], [], 0, "NONE"];
    private _casualty = _group createUnit ["B_Soldier_AR_F", [3202, 3200, 0], [], 0, "NONE"];
    {private _unit = _x; {_unit disableAI _x} forEach ["AUTOTARGET", "TARGET", "AUTOCOMBAT", "MOVE"]} forEach [_shooter, _casualty];
    ["lc_handoffSpawn", [_shooter, _casualty]] call CBA_fnc_serverEvent;
}] remoteExecCall ["call", lc_hcOwner];
private _deadline = diag_tickTime + 90;
waitUntil {sleep 0.2; !isNil "lc_handoffShooter" || {diag_tickTime >= _deadline}};
if (isNil "lc_handoffShooter") exitWith {};
_deadline = diag_tickTime + 30;
waitUntil {sleep 0.1; (lc_handoffShooter getVariable ["uksf_telemetry_captureWatched", false] && {lc_handoffCasualty getVariable ["uksf_telemetry_captureWatched", false]}) || {diag_tickTime >= _deadline}};
{
    private _handlers = _x getVariable ["uksf_telemetry_captureWatchHandlers", []];
    private _index = _handlers findIf {(_x select 0) isEqualTo "Local"};
    if (_index >= 0) then {_x removeEventHandler ["Local", (_handlers select _index) select 1]};
    INFO_2("[LCHANDOFF] capture-local-suppressed %1 %2",netId _x,_index >= 0);
} forEach [lc_handoffShooter, lc_handoffCasualty];
lc_handoffShooter addEventHandler ["Local", {INFO_1("[LCHANDOFF] local shooter %1",_this select 1)}];
lc_handoffCasualty addEventHandler ["Local", {INFO_1("[LCHANDOFF] local casualty %1",_this select 1)}];
lc_handoffShooter addEventHandler ["FiredMan", {
    params ["", "", "", "", "", "", "_projectile"];
    if (!isNull _projectile) then {
        private _direction = (aimPos lc_handoffTarget) vectorDiff (getPosASL _projectile);
        _projectile setVelocity (vectorNormalized _direction vectorMultiply 900);
    };
}];
INFO_5("[LCHANDOFF] ready %1 %2 %3 %4 %5",netId lc_handoffShooter,netId lc_handoffCasualty,netId lc_handoffTarget,owner lc_handoffShooter,lc_hcOwner);
lc_handoffFrame = addMissionEventHandler ["EachFrame", {
    if (local lc_handoffShooter && {local lc_handoffCasualty}) then {
        private _stamp = call uksf_telemetry_fnc_captureStamp;
        private _shooterSerial = lc_handoffShooter getVariable ["uksf_telemetry_captureSerial", -1];
        private _casualtySerial = lc_handoffCasualty getVariable ["uksf_telemetry_captureSerial", -1];
        INFO_2("[LCHANDOFF] serial-before %1 %2",_shooterSerial,_casualtySerial);
        lc_handoffShooter forceWeaponFire [currentWeapon lc_handoffShooter, "Single"];
        lc_handoffCasualty setDamage 1;
        INFO_2("[LCHANDOFF] events %1 %2",_stamp,diag_tickTime);
        lc_handoffDone = true;
        removeMissionEventHandler ["EachFrame", lc_handoffFrame];
    };
}];
_deadline = diag_tickTime + 180;
waitUntil {sleep 0.2; (missionNamespace getVariable ["lc_handoffDone", false]) || {diag_tickTime >= _deadline}};
sleep 3;
INFO_2("[LCHANDOFF] finish %1 %2",alive lc_handoffCasualty,damage lc_handoffTarget);
