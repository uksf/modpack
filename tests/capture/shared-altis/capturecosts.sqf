#define PREFIX lccosts
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
if (hasInterface) exitWith {
    lcCostIds = [];
    ["uksf_telemetry_costReport", {
        params ["_id", "", "_frames", "_values"];
        if (_frames > 0 && {count _values == (1 + count uksf_telemetry_areas)}) then {lcCostIds pushBackUnique _id};
    }] call CBA_fnc_addEventHandler;
    private _report = {
        params ["_phase", "_data"];
        [_phase, _data] remoteExecCall ["lcCosts_fnc_result", 2];
    };
    waitUntil {sleep 0.2; (missionNamespace getVariable ["lcCostPhase", ""]) isEqualTo "denied"};
    [] remoteExecCall ["uksf_telemetry_fnc_requestCosts", 2];
    ["markers", false] remoteExecCall ["uksf_telemetry_fnc_setArea", 2];
    sleep 8;
    ["denied", +lcCostIds] call _report;
    waitUntil {sleep 0.2; (missionNamespace getVariable ["lcCostPhase", ""]) isEqualTo "curator"};
    lcCostIds = [];
    private _requestLimit = diag_tickTime + 20;
    while {count lcCostIds < 3 && {diag_tickTime < _requestLimit}} do {
        [] remoteExecCall ["uksf_telemetry_fnc_requestCosts", 2];
        sleep 5;
    };
    ["requested", +lcCostIds] call _report;
    ["markers", false] remoteExecCall ["uksf_telemetry_fnc_setArea", 2];
    sleep 3;
    openCuratorInterface;
    private _limit = diag_tickTime + 30;
    waitUntil {sleep 0.2; !isNull findDisplay 312 || {diag_tickTime > _limit}};
    if (isNull findDisplay 312) exitWith {["panel", "no curator display"] call _report};
    private _before = allDisplays;
    call uksf_telemetry_fnc_showCosts;
    private _panel = (allDisplays - _before) param [0, displayNull];
    if (isNull _panel) exitWith {["panel", "no cost display"] call _report};
    sleep 14;
    private _controls = allControls _panel;
    private _pickerIndex = _controls findIf {ctrlType _x == 4};
    private _picker = _controls select _pickerIndex;
    private _markers = _controls findIf {ctrlText _x isEqualTo "Map markers"};
    private _buildings = _controls findIf {ctrlText _x isEqualTo "Building changes"};
    private _names = [];
    for "_i" from 0 to (lbSize _picker - 1) do {_names pushBack (_picker lbText _i)};
    private _texts = [ctrlText (_controls select (_pickerIndex + 1)), ctrlText (_controls select (_markers + 1)), ctrlText (_controls select (_markers + 2)), ctrlText (_controls select (_buildings + 1))];
    ["panel", [_names, _texts]] call _report;
    (_controls select (_markers + 2)) ctrlActivate true;
    sleep 2;
    ["toggled", ctrlText (_controls select (_markers + 2))] call _report;
    _panel closeDisplay 1;
    sleep 4;
    lcCostIds = [];
    sleep 12;
    ["closed", [isNull _panel, +lcCostIds]] call _report;
};
if (!isServer) exitWith {};
private _limit = diag_tickTime + 180;
waitUntil {sleep 0.25; count (call uksf_telemetry_fnc_captureMembers) == 3 || {diag_tickTime > _limit}};
private _ids = (call uksf_telemetry_fnc_captureMembers) apply {_x#1};
if (count _ids != 3) exitWith {INFO_1("fail producers %1",_ids)};
private _player = (allPlayers - entities "HeadlessClient_F") param [0, objNull];
[objNull, objNull, _player, true] call uksf_curator_fnc_curatorUnassign;
lcCostResults = createHashMap;
lcCosts_fnc_result = {
    params ["_phase", "_data"];
    private _markersOff = "markers" in uksf_telemetry_disabledAreas;
    INFO_3("result %1 %2 markersOff %3",_phase,str _data,_markersOff);
    lcCostResults set [_phase, [_data, _markersOff]];
};
publicVariable "lcCosts_fnc_result";
sleep 1;
lcCostPhase = "denied";
publicVariable "lcCostPhase";
_limit = diag_tickTime + 60;
waitUntil {sleep 0.25; "denied" in lcCostResults || {diag_tickTime > _limit}};
[objNull, objNull, _player, true] call uksf_curator_fnc_curatorUnassign;
[_player] call uksf_curator_fnc_curatorAssign;
_limit = diag_tickTime + 30;
private _authorised = {owner _player >= 2 && {allCurators findIf {
    private _unit = getAssignedCuratorUnit _x;
    !isNull _unit && {owner _unit == owner _player}
} >= 0}};
waitUntil {sleep 0.25; call _authorised || {diag_tickTime > _limit}};
private _assigned = call _authorised;
INFO_1("curator assigned %1",_assigned);
if (!_assigned) exitWith {};
lcCostPhase = "curator";
publicVariable "lcCostPhase";
_limit = diag_tickTime + 150;
waitUntil {sleep 0.25; "closed" in lcCostResults || {"panel" in lcCostResults && {(lcCostResults get "panel") select 0 isEqualType ""}} || {diag_tickTime > _limit}};
INFO_2("done %1 %2",uksf_telemetry_runId,_ids);
