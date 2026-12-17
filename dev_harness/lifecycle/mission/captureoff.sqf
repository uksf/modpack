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
if (_startedOff) exitWith {
    ["started", 20] call _sample;
    INFO_2("offstart %1 %2",uksf_telemetry_runId,_ids);
};
["before", 20] call _sample;
[false] call _set;
["during", 40] call _sample;
[true] call _set;
["after", 60] call _sample;
[false] call _set;
sleep 2;
INFO_2("done %1 %2",uksf_telemetry_runId,_ids);
