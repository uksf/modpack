#define PREFIX lcoff
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _startedOff = (missionNamespace getVariable ["uksf_telemetry_enabled", true]) isEqualTo false;
lcOffSpawn = {
    params ["_offset"];
    private _group = createGroup [west, true];
    _group setVariable ["acex_headless_blacklist", true, true];
    private _unit = _group createUnit ["B_Soldier_F", [14600 + clientOwner * 2, 16700 + _offset, 0], [], 0, "NONE"];
    _unit disableAI "ALL";
    _unit
};
lcOffUnit = [0] call lcOffSpawn;
["lcoff_activity", {
    params ["_phase", "_offset"];
    lcOffUnit setPosASL ((getPosASL lcOffUnit) vectorAdd [0, 2, 0]);
    [_offset] call lcOffSpawn;
    INFO_1("activity %1",_phase);
}] call CBA_fnc_addEventHandler;
if (!isServer) exitWith {};
private _restarted = _startedOff && {(missionNamespace getVariable ["lc_captureStartOff", false]) isEqualTo false};
private _members = [3, missionNamespace getVariable ["lc_offRestartMembers", 3]] select _restarted;
private _limit = diag_tickTime + 240;
waitUntil {sleep 0.25; count (call uksf_telemetry_fnc_captureMembers) == _members || {diag_tickTime > _limit}};
private _ids = (call uksf_telemetry_fnc_captureMembers) apply {_x#1};
if (count _ids != _members) exitWith {INFO_1("fail producers %1",_ids)};
private _sample = {
    params ["_phase", "_offset"];
    private _marker = createMarker ["lcOff_" + _phase, [14600, 16700]];
    _marker setMarkerText _phase;
    deleteMarker _marker;
    ["lcoff_activity", [_phase, _offset]] call CBA_fnc_globalEvent;
    private _end = diag_tickTime + 12;
    waitUntil {sleep 0.2; diag_tickTime >= _end};
};
private _set = {
    params ["_enabled"];
    private _accepted = ["uksf_telemetry_enabled", _enabled, 0, "server", true] call CBA_settings_fnc_set;
    INFO_2("set %1 %2",_enabled,_accepted);
};
private _area = {
    params ["_name", "_enabled"];
    private _accepted = [_name, _enabled] call uksf_telemetry_fnc_setArea;
    INFO_3("area %1 %2 %3",_name,_enabled,_accepted);
};
private _refresh = {
    ["CBA_settings_refreshSetting", "uksf_telemetry_enabled"] call CBA_fnc_globalEvent;
    INFO("refresh");
};
if (_startedOff) exitWith {
    ["started", 20] call _sample;
    INFO_2("offstart %1 %2",uksf_telemetry_runId,_ids);
};
private _fnc_flag = {
    params ["_object", "_event"];
    if (isNull _object) exitWith {0};
    parseNumber ((_object getEventHandlerInfo [_event, 0]) select 0)
};
["before", 20] call _sample;
["weather", false] call _area;
["fps", false] call _area;
private _mlrs = createVehicle ["B_MBT_01_mlrs_F", [14720, 16800, 0], [], 0, "NONE"];
createVehicleCrew _mlrs;
_mlrs addEventHandler ["Fired", {
    params ["", "", "", "", "", "", "_projectile"];
    missionNamespace setVariable ["lcOffShot", _projectile];
}];
private _magazine = "12Rnd_230mm_rockets";
if !(_magazine in magazines _mlrs) then {_magazine = (magazines _mlrs) param [0, ""]};
if (_magazine isNotEqualTo "") then {_mlrs doArtilleryFire [[16720, 18800, 0], _magazine, 1]};
private _shotDeadline = diag_tickTime + 20;
waitUntil {sleep 0.2; !isNull (missionNamespace getVariable ["lcOffShot", objNull]) || {diag_tickTime > _shotDeadline}};
private _shot = missionNamespace getVariable ["lcOffShot", objNull];
if (!isNull _shot && {isNil {_shot getVariable "uksf_telemetry_shotSeq"}}) then {[_shot, 9, typeOf _shot] call uksf_telemetry_fnc_eventProjectile};
lcOffChildren = [];
if (!isNull _shot) then {
    _shot addEventHandler ["SubmunitionCreated", {
        params ["", "_child"];
        private _handlers = parseNumber ((_child getEventHandlerInfo ["HitPart", 0]) select 0) + parseNumber ((_child getEventHandlerInfo ["SubmunitionCreated", 0]) select 0);
        lcOffChildren pushBack [_child, _handlers, parseNumber !isNil {_child getVariable "uksf_telemetry_shotSeq"}];
    }];
};
private _probe = createVehicle ["SmokeShell", [14600, 16800, 0], [], 0, "CAN_COLLIDE"];
[_probe, 1, "SmokeShell"] call uksf_telemetry_fnc_eventProjectile;
private _hitBefore = [_probe, "HitPart"] call _fnc_flag;
private _boomBefore = [_probe, "HitExplosion"] call _fnc_flag;
private _subBefore = [_probe, "SubmunitionCreated"] call _fnc_flag;
["paths", false] call _area;
private _hitPaths = [_probe, "HitPart"] call _fnc_flag;
private _pathsCleared = count uksf_telemetry_captureProjectiles;
["paths", true] call _area;
[false] call _set;
call _refresh;
private _pauseDeadline = diag_tickTime + 5;
waitUntil {sleep 0.05; uksf_telemetry_capturePaused || {diag_tickTime > _pauseDeadline}};
private _hitPause = [_probe, "HitPart"] call _fnc_flag;
private _boomPause = [_probe, "HitExplosion"] call _fnc_flag;
private _subPause = [_probe, "SubmunitionCreated"] call _fnc_flag;
private _childClass = "";
if (!isNull _shot) then {_childClass = getText (configFile >> "CfgAmmo" >> typeOf _shot >> "submunitionAmmo")};
private _childDeadline = diag_tickTime + 25;
waitUntil {sleep 0.25; lcOffChildren isNotEqualTo [] || {diag_tickTime > _childDeadline}};
private _children = lcOffChildren apply {_x select 0};
private _childHandlers = 0;
private _childSeq = 0;
{
    _childHandlers = _childHandlers + (_x select 1);
    _childSeq = _childSeq + (_x select 2);
} forEach lcOffChildren;
["markers", false] call _area;
private _gap = createMarker ["lcOff_gap", [14600, 16700]];
_gap setMarkerText "gap";
deleteMarker _gap;
["markers", true] call _area;
["fps", true] call _area;
["fps", false] call _area;
["during", 40] call _sample;
[true] call _set;
call _refresh;
private _resumeDeadline = diag_tickTime + 5;
waitUntil {sleep 0.05; !uksf_telemetry_capturePaused || {diag_tickTime > _resumeDeadline}};
private _pathAfter = uksf_telemetry_captureProjectiles findIf {(_x select 0) in _children};
private _projectileSummary = str [_hitBefore, _boomBefore, _subBefore, _hitPaths, _pathsCleared, _hitPause, _boomPause, _subPause, count _children, _childHandlers, _childSeq, _pathAfter, _childClass];
INFO_1("projectile %1",_projectileSummary);
deleteVehicle _probe;
{deleteVehicle _x} forEach crew _mlrs;
deleteVehicle _mlrs;
private _back = createMarker ["lcOff_back", [14600, 16720]];
_back setMarkerText "back";
["after", 60] call _sample;
[false] call _set;
sleep 2;
INFO_2("done %1 %2",uksf_telemetry_runId,_ids);
