#define PREFIX lcloadout
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"

if (hasInterface) exitWith {
    waitUntil {sleep 0.2; !isNull player && {alive player}};
    player allowDamage false;
    player setPosATL [14600, 16700, 0];
    waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
    sleep 5;
    private _report = {
        params ["_step"];
        ["lcloadout_step", [_step, netId player, str (getUnitLoadout player)]] call CBA_fnc_serverEvent;
    };
    ["spawn"] call _report;
    private _launcher = ["launch_NLAW_F", "launch_RPG32_F"] select (secondaryWeapon player isEqualTo "launch_NLAW_F");
    player addWeapon _launcher;
    sleep 2;
    ["weapon"] call _report;
    private _magazine = (magazines player) param [0, ""];
    ["lcloadout_note", ["magazine", _magazine]] call CBA_fnc_serverEvent;
    if (_magazine isNotEqualTo "") then {player removeMagazines _magazine};
    sleep 2;
    ["magazine"] call _report;
    private _hat = ["H_Cap_red", "H_Beret_blk"] select (headgear player isEqualTo "H_Cap_red");
    player addHeadgear _hat;
    sleep 2;
    ["headgear"] call _report;
    ["ready-off"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "off"};
    private _goggles = ["G_Bandanna_blk", "G_Bandanna_oli"] select (goggles player isEqualTo "G_Bandanna_blk");
    player addGoggles _goggles;
    sleep 2;
    ["off-changed"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "on"};
    sleep 1;
    ["back-on"] call _report;
};

if (!isServer) exitWith {};

lcloadout_ready = false;
lcloadout_offChanged = false;
["lcloadout_step", {
    params ["_step", "_id", "_loadout"];
    INFO_3("[LCLOADOUT] step %1 %2 %3",_step,_id,_loadout);
    if (_step isEqualTo "ready-off") then {lcloadout_ready = true};
    if (_step isEqualTo "off-changed") then {lcloadout_offChanged = true};
}] call CBA_fnc_addEventHandler;
["lcloadout_note", {
    params ["_name", "_value"];
    INFO_2("[LCLOADOUT] note %1 %2",_name,_value);
}] call CBA_fnc_addEventHandler;

waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
INFO_1("[LCLOADOUT] run %1",uksf_telemetry_runId);
private _limit = diag_tickTime + 120;
waitUntil {sleep 0.25; lcloadout_ready || {diag_tickTime > _limit}};
if (!lcloadout_ready) exitWith {INFO("[LCLOADOUT] fail ready")};

["loadouts", false] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "off";
publicVariable "lcloadout_phase";
_limit = diag_tickTime + 30;
waitUntil {sleep 0.25; lcloadout_offChanged || {diag_tickTime > _limit}};
if (!lcloadout_offChanged) exitWith {INFO("[LCLOADOUT] fail off")};
sleep 2;
["loadouts", true] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "on";
publicVariable "lcloadout_phase";

private _group = createGroup [east, true];
_group setVariable ["acex_headless_blacklist", true, true];
private _ai = _group createUnit ["O_Soldier_F", [14640, 16820, 0], [], 0, "NONE"];
_ai disableAI "ALL";
_ai allowDamage false;
sleep 3;
_ai addWeapon "hgun_P07_F";
sleep 2;
INFO_1("[LCLOADOUT] ai %1",netId _ai);
INFO("[LCLOADOUT] done");
