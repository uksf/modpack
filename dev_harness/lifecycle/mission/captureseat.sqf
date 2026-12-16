#define PREFIX lc
#define COMPONENT seat
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
waitUntil {sleep 0.5; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _vehicle = createVehicle ["B_MRAP_01_hmg_F", [3230, 3230, 0], [], 0, "CAN_COLLIDE"];
private _group = createGroup west;
private _rider = _group createUnit ["B_Soldier_F", [3232, 3230, 0], [], 0, "NONE"];
_rider disableAI "MOVE";
_rider moveInCargo _vehicle;
sleep 2;
private _begin = diag_tickTime;
_rider action ["MoveToGunner", _vehicle];
sleep 0.1;
private _weapon = _vehicle currentWeaponTurret [0];
_rider forceWeaponFire [_weapon, "manual"];
sleep 0.1;
_rider action ["MoveToCargo", _vehicle, 0];
private _elapsed = diag_tickTime - _begin;
diag_log text format ["[LCSEAT] done %1 %2 %3 %4 %5", netId _rider, netId _vehicle, _elapsed, _weapon, uksf_telemetry_runId];
waitUntil {sleep 0.2; !isNil "lc_hcOwner"};
["lc_seatPartner", {lc_seatPartner = _this select 0}] call CBA_fnc_addEventHandler;
["lc_seatPartnerQueued", {lc_seatPartnerQueued = true}] call CBA_fnc_addEventHandler;
lc_seatVehicle = _vehicle;
publicVariable "lc_seatVehicle";
[{
    [] spawn {
        waitUntil {sleep 0.1; !isNil "lc_seatVehicle"};
        private _group = createGroup west;
        _group setVariable ["acex_headless_blacklist", true, true];
        private _partner = _group createUnit ["B_Soldier_F", [3234, 3230, 0], [], 0, "NONE"];
        _partner moveInCargo [lc_seatVehicle, 1];
        ["lc_seatPartner", [_partner]] call CBA_fnc_serverEvent;
        waitUntil {sleep 0.05; missionNamespace getVariable ["lc_seatSwapGo", false]};
        _partner action ["MoveToGunner", lc_seatVehicle];
        private _queuedBy = diag_tickTime + 30;
        waitUntil {sleep 0.1; ((_partner getVariable ["uksf_telemetry_seat", []]) param [1, ""]) isEqualTo "turret" || {diag_tickTime >= _queuedBy}};
        if (((_partner getVariable ["uksf_telemetry_seat", []]) param [1, ""]) isEqualTo "turret") then {["lc_seatPartnerQueued", []] call CBA_fnc_serverEvent};
    };
}] remoteExecCall ["call", lc_hcOwner];
private _deadline = diag_tickTime + 60;
waitUntil {sleep 0.1; !isNil "lc_seatPartner" || {diag_tickTime >= _deadline}};
if (isNil "lc_seatPartner") exitWith {diag_log "[LCSEAT] partner timeout"};
sleep 2;
_rider action ["MoveToGunner", _vehicle];
sleep 0.3;
lc_seatSwapGo = true;
publicVariable "lc_seatSwapGo";
_deadline = diag_tickTime + 15;
waitUntil {sleep 0.1; gunner _vehicle isEqualTo lc_seatPartner || {diag_tickTime >= _deadline}};
sleep 2;
diag_log text format ["[LCSEAT] swap %1 %2 %3 %4 %5", netId _rider, netId lc_seatPartner, owner _rider, owner lc_seatPartner, gunner _vehicle isEqualTo lc_seatPartner];
_deadline = diag_tickTime + 30;
waitUntil {sleep 0.1; (((_rider getVariable ["uksf_telemetry_seat", []]) param [1, ""]) isEqualTo "cargo" && {!isNil "lc_seatPartnerQueued"}) || {diag_tickTime >= _deadline}};
if (((_rider getVariable ["uksf_telemetry_seat", []]) param [1, ""]) isEqualTo "cargo" && {!isNil "lc_seatPartnerQueued"}) then {INFO("[LCSEAT] queued")};
