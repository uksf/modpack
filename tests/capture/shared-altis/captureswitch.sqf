#define PREFIX lcswitch
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _group = createGroup [west, true];
_group setVariable ["acex_headless_blacklist", true, true];
private _unit = _group createUnit ["B_Soldier_F", [14600 + clientOwner * 2, 16700, 0], [], 0, "NONE"];
_unit disableAI "ALL";
if (!isServer) exitWith {};
private _limit = diag_tickTime + 180;
waitUntil {sleep 0.25; count (call uksf_telemetry_fnc_captureMembers) == 3 || {diag_tickTime > _limit}};
private _ids = (call uksf_telemetry_fnc_captureMembers) apply {_x#1};
if (count _ids != 3) exitWith {INFO_1("fail producers %1",_ids)};
private _switch = missionNamespace getVariable ["uksf_telemetry_fnc_setArea", {false}];
private _sample = {
    params ["_phase"];
    private _marker = createMarker ["lcMarker_" + _phase, [14600,16700]];
    _marker setMarkerText _phase;
    deleteMarker _marker;
    private _end = diag_tickTime + 14;
    waitUntil {sleep 0.2; diag_tickTime >= _end};
};
lcCostReports = [];
private _handler = ["uksf_telemetry_costReport", {
    params ["_id", "_role", "_frames", "_values"];
    if (_frames > 0 && {count _values == (1 + count uksf_telemetry_areas)} && {_values select 0 > 0}) then {lcCostReports pushBackUnique _id};
}] call CBA_fnc_addEventHandler;
[clientOwner] remoteExecCall ["uksf_telemetry_fnc_measureCosts", 0];
["before"] call _sample;
["uksf_telemetry_costReport", _handler] call CBA_fnc_removeEventHandler;
if ((_ids - lcCostReports) isNotEqualTo []) exitWith {INFO_1("fail cost reports %1",lcCostReports)};
private _denied = ["positions", "identity", "shots", "hits", "deaths"] findIf {[_x, false] call _switch};
if (_denied >= 0) exitWith {INFO_1("fail core accepted %1",_denied)};
private _areas = +uksf_telemetry_areas;
{[_x, false] call _switch} forEach _areas;
if (missionNamespace getVariable ["lc_switchRejoin", false]) then {
    INFO("rejoin while disabled");
    _limit = diag_tickTime + 240;
    waitUntil {
        sleep 0.25;
        private _active = (call uksf_telemetry_fnc_captureMembers) apply {_x#1};
        (count _active == 3 && {(_active - _ids) isNotEqualTo []}) || {diag_tickTime > _limit}
    };
    _ids = (call uksf_telemetry_fnc_captureMembers) apply {_x#1};
};
["during"] call _sample;
{[_x, true] call _switch} forEach _areas;
["after"] call _sample;
INFO_2("done %1 %2",uksf_telemetry_runId,_ids);
