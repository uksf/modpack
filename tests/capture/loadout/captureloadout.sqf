#define PREFIX lcloadout
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"

if (hasInterface) exitWith {
    ["client-stage", "entered"] call lc_fnc_log;
    waitUntil {sleep 0.2; !isNull player};
    lcloadout_inPlay = false;
    player addEventHandler ["Respawn", {
        params ["_unit"];
        lcloadout_firstKit = [netId _unit, str (getUnitLoadout _unit)];
        lcloadout_inPlay = true;
    }];
    ["client-stage", format ["alive %1", alive player]] call lc_fnc_log;
    if (alive player) then {
        lcloadout_firstKit = [netId player, str (getUnitLoadout player)];
        lcloadout_inPlay = true;
    };
    waitUntil {sleep 0.2; lcloadout_inPlay && {alive player}};
    ["client-stage", "in-play"] call lc_fnc_log;
    player allowDamage false;
    player setPosATL [14600, 16700, 0];
    ["client-stage", "capture-wait"] call lc_fnc_log;
    waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
    ["client-stage", "capture-active"] call lc_fnc_log;
    private _fnc_stable = {
        params ["_unit"];
        private _previous = "";
        private _matches = 0;
        private _limit = diag_tickTime + 30;
        waitUntil {
            sleep 0.25;
            private _current = str (getUnitLoadout _unit);
            if (_current isEqualTo _previous && {_previous isNotEqualTo ""}) then {
                _matches = _matches + 1;
            } else {
                _matches = 0;
            };
            _previous = _current;
            _matches >= 8 || {diag_tickTime > _limit}
        };
    };
    private _report = {
        params ["_step", ["_loadout", str (getUnitLoadout player)], ["_id", netId player]];
        ["lcloadout_step", [_step, _id, call uksf_telemetry_fnc_captureStamp, _loadout]] call CBA_fnc_serverEvent;
    };
    lcloadout_failed = false;
    private _respawn = {
        params ["_step"];
        private _old = player;
        lcloadout_firstKit = nil;
        player allowDamage true;
        player setDamage 1;
        private _limit = diag_tickTime + 60;
        private _ready = false;
        waitUntil {
            sleep 0.2;
            _ready = alive player && {player isNotEqualTo _old} && {!isNil "lcloadout_firstKit"};
            _ready || {diag_tickTime > _limit}
        };
        if (!_ready) exitWith {
            lcloadout_failed = true;
            ["fail-respawn"] call _report;
        };
        player allowDamage false;
        lcloadout_firstKit params ["_firstId", "_firstKit"];
        [_step + "-first", _firstKit, _firstId] call _report;
        [player] call _fnc_stable;
        [_step] call _report;
    };
    private _change = {
        params ["_step", "_code"];
        isNil _code;
        [player] call _fnc_stable;
        [_step] call _report;
    };
    lcloadout_firstKit params ["_spawnId", "_spawnKit"];
    ["spawn-first", _spawnKit, _spawnId] call _report;
    [player] call _fnc_stable;
    ["spawn"] call _report;
    ["ammo", {player setAmmo [primaryWeapon player, 1]}] call _change;
    ["weapon", {player addWeapon "launch_RPG32_F"}] call _change;
    ["magazine", {
        private _magazine = (magazines player) param [0, ""];
        if (_magazine isNotEqualTo "") then {player removeMagazines _magazine};
    }] call _change;
    lcloadout_headgear = headgear player;
    ["headgear", {player addHeadgear (["H_Cap_red", "H_Beret_blk"] select (lcloadout_headgear isEqualTo "H_Cap_red"))}] call _change;
    ["headgear-back", {if (lcloadout_headgear isEqualTo "") then {removeHeadgear player} else {player addHeadgear lcloadout_headgear}}] call _change;
    ["goggles", {player addGoggles "G_Bandanna_blk"}] call _change;
    ["backpack", {
        removeBackpack player;
        player addBackpack "B_AssaultPack_mcamo";
        clearAllItemsFromBackpack player;
        (backpackContainer player) addItemCargoGlobal ["G_Bandanna_khk", 1];
        (backpackContainer player) addWeaponWithAttachmentsCargoGlobal [["hgun_P07_F", "muzzle_snds_L", "", "", ["16Rnd_9x21_Mag", 12], [], ""], 1];
    }] call _change;
    ["holster", {
        private _handgun = (getUnitLoadout player) select 2;
        player removeWeapon (handgunWeapon player);
        (backpackContainer player) addWeaponWithAttachmentsCargoGlobal [_handgun, 1];
    }] call _change;
    ["unpack", {clearWeaponCargoGlobal (backpackContainer player)}] call _change;
    ["ready-off"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "off"};
    ["off-changed", {player addGoggles "G_Bandanna_oli"}] call _change;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "on"};
    sleep 3;
    ["back-on"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "off-still"};
    ["still-off"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "on-still"};
    sleep 3;
    ["still-on"] call _report;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "off-revert"};
    private _hat = headgear player;
    private _other = ["H_Cap_red", "H_Beret_blk"] select (_hat isEqualTo "H_Cap_red");
    ["revert-changed", {player addHeadgear _other}] call _change;
    ["revert-off", {if (_hat isEqualTo "") then {removeHeadgear player} else {player addHeadgear _hat}}] call _change;
    waitUntil {sleep 0.2; missionNamespace getVariable ["lcloadout_phase", ""] isEqualTo "on-revert"};
    sleep 3;
    ["revert-on"] call _report;
    ["respawn"] call _respawn;
    if (lcloadout_failed) exitWith {};
    ["respawn-changed", {player addGoggles "G_Bandanna_oli"}] call _change;
    ["respawn-same"] call _respawn;
    if (lcloadout_failed) exitWith {};
    ["client-done"] call _report;
};

if (!isServer) exitWith {};

lcloadout_ready = false;
lcloadout_offChanged = false;
lcloadout_clientDone = false;
lcloadout_backOn = false;
lcloadout_stillReady = false;
lcloadout_revertReady = false;
lcloadout_respawnFailed = false;
["lcloadout_step", {
    params ["_step", "_id", "_stamp", "_loadout"];
    INFO_4("[LCLOADOUT] step %1 %2 %3 %4",_step,_id,_stamp,_loadout);
    if (_step isEqualTo "ready-off") then {lcloadout_ready = true};
    if (_step isEqualTo "off-changed") then {lcloadout_offChanged = true};
    if (_step isEqualTo "client-done") then {lcloadout_clientDone = true};
    if (_step isEqualTo "back-on") then {lcloadout_backOn = true};
    if (_step isEqualTo "still-off") then {lcloadout_stillReady = true};
    if (_step isEqualTo "revert-off") then {lcloadout_revertReady = true};
    if (_step isEqualTo "fail-respawn") then {lcloadout_respawnFailed = true};
}] call CBA_fnc_addEventHandler;

waitUntil {sleep 0.2; (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) && {!isNil "lc_hcOwner"}};
INFO_1("[LCLOADOUT] run %1",uksf_telemetry_runId);
private _flashGroup = createGroup [east, true];
_flashGroup setVariable ["acex_headless_blacklist", true, true];
private _flash = _flashGroup createUnit ["O_Soldier_F", [14620, 16800, 0], [], 0, "NONE"];
_flash allowDamage true;
_flash setDamage 1;
INFO_1("[LCLOADOUT] flash %1",netId _flash);
private _fnc_ai = {
    params ["_offset"];
    private _group = createGroup [east, true];
    _group setVariable ["acex_headless_blacklist", true, true];
    private _unit = _group createUnit ["O_Soldier_F", [14640 + _offset, 16820, 0], [], 0, "NONE"];
    _unit disableAI "ALL";
    _unit allowDamage false;
    _unit
};
private _fnc_log = {
    params ["_label", "_unit"];
    INFO_4("[LCLOADOUT] ai %1 %2 %3 %4",_label,netId _unit,call uksf_telemetry_fnc_captureStamp,str (getUnitLoadout _unit));
};
private _kept = [0] call _fnc_ai;
private _gone = [5] call _fnc_ai;
private _home = [10] call _fnc_ai;
sleep 4;
["kept-start", _kept] call _fnc_log;
["gone-start", _gone] call _fnc_log;
["home-start", _home] call _fnc_log;
INFO_1("[LCLOADOUT] gone %1",netId _gone);
deleteVehicle _gone;
(group _home) setGroupOwner lc_hcOwner;
private _limit = diag_tickTime + 30;
waitUntil {sleep 0.2; !local _home || {diag_tickTime > _limit}};
INFO_2("[LCLOADOUT] home moved %1 %2",local _home,owner _home);
sleep 3;
[_home, "H_Cap_red"] remoteExecCall ["addHeadgear", lc_hcOwner];
sleep 3;
(group _home) setGroupOwner 2;
_limit = diag_tickTime + 30;
waitUntil {sleep 0.2; (local _home && {(_home getVariable ["uksf_telemetry_captureSerial", -1]) >= 0}) || {diag_tickTime > _limit}};
sleep 4;
["home-return", _home] call _fnc_log;

_limit = diag_tickTime + 180;
waitUntil {sleep 0.25; lcloadout_ready || {diag_tickTime > _limit}};
if (!lcloadout_ready) exitWith {INFO("[LCLOADOUT] fail ready")};
["loadouts", false] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "off";
publicVariable "lcloadout_phase";
_kept addHeadgear "H_Cap_red";
private _new = [15] call _fnc_ai;
_limit = diag_tickTime + 30;
waitUntil {sleep 0.25; lcloadout_offChanged || {diag_tickTime > _limit}};
if (!lcloadout_offChanged) exitWith {INFO("[LCLOADOUT] fail off")};
sleep 2;
["loadouts", true] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "on";
publicVariable "lcloadout_phase";
sleep 5;
["kept-on", _kept] call _fnc_log;
["new-on", _new] call _fnc_log;
_kept addWeapon "hgun_P07_F";
_limit = diag_tickTime + 120;
waitUntil {sleep 0.25; lcloadout_backOn || {diag_tickTime > _limit}};
if (!lcloadout_backOn) exitWith {INFO("[LCLOADOUT] fail back-on")};
private _plain = [20] call _fnc_ai;
private _flip = [25] call _fnc_ai;
sleep 2;
["plain-start", _plain] call _fnc_log;
["flip-start", _flip] call _fnc_log;
private _flipHat = headgear _flip;
["loadouts", false] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "off-still";
publicVariable "lcloadout_phase";
_limit = diag_tickTime + 90;
waitUntil {sleep 0.25; lcloadout_stillReady || {diag_tickTime > _limit}};
if (!lcloadout_stillReady) exitWith {INFO("[LCLOADOUT] fail still")};
["loadouts", true] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "on-still";
publicVariable "lcloadout_phase";
sleep 4;
["plain-on", _plain] call _fnc_log;
["flip-still", _flip] call _fnc_log;
["loadouts", false] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "off-revert";
publicVariable "lcloadout_phase";
private _flipOther = ["H_Cap_red", "H_Beret_blk"] select (_flipHat isEqualTo "H_Cap_red");
_flip addHeadgear _flipOther;
["flip-changed", _flip] call _fnc_log;
if (_flipHat isEqualTo "") then {removeHeadgear _flip} else {_flip addHeadgear _flipHat};
_limit = diag_tickTime + 90;
waitUntil {sleep 0.25; lcloadout_revertReady || {diag_tickTime > _limit}};
if (!lcloadout_revertReady) exitWith {INFO("[LCLOADOUT] fail revert")};
["loadouts", true] call uksf_telemetry_fnc_setArea;
lcloadout_phase = "on-revert";
publicVariable "lcloadout_phase";
sleep 4;
["plain-again", _plain] call _fnc_log;
["flip-on", _flip] call _fnc_log;
_limit = diag_tickTime + 180;
waitUntil {sleep 0.25; lcloadout_clientDone || {lcloadout_respawnFailed} || {diag_tickTime > _limit}};
if (lcloadout_respawnFailed) exitWith {INFO("[LCLOADOUT] fail respawn")};
sleep 3;
INFO("[LCLOADOUT] done");
