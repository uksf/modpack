#define PREFIX lc
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
waitUntil {sleep 0.5; (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) && {!isNil "lc_hcOwner"}};
private _alpha = createGroup west;
_alpha setVariable ["acex_headless_blacklist", true, true];
_alpha setGroupIdGlobal ["LCReturnAlpha"];
lc_returnUnit = _alpha createUnit ["B_Soldier_F", [3260, 3260, 0], [], 0, "NONE"];
lc_returnUnit disableAI "MOVE";
["lc_returnBravo", {lc_returnBravo = _this select 0}] call CBA_fnc_addEventHandler;
[{
    private _bravo = createGroup west;
    _bravo setVariable ["acex_headless_blacklist", true, true];
    _bravo setGroupIdGlobal ["LCReturnBravo"];
    _bravo deleteGroupWhenEmpty false;
    (_bravo createUnit ["B_Soldier_F", [3270, 3260, 0], [], 0, "NONE"]) disableAI "MOVE";
    ["lc_returnBravo", [_bravo]] call CBA_fnc_serverEvent;
}] remoteExecCall ["call", lc_hcOwner];
private _deadline = diag_tickTime + 60;
waitUntil {sleep 0.2; !isNil "lc_returnBravo" || {diag_tickTime >= _deadline}};
if (isNil "lc_returnBravo") exitWith {INFO("[LCRETURN] bravo timeout")};
_deadline = diag_tickTime + 30;
waitUntil {sleep 0.2; (lc_returnUnit getVariable ["uksf_telemetry_captureSerial", -1]) >= 0 || {diag_tickTime >= _deadline}};
private _serial = lc_returnUnit getVariable ["uksf_telemetry_captureSerial", -1];
INFO_2("[LCRETURN] enrolled %1 %2",netId lc_returnUnit,_serial);
[lc_returnUnit] joinSilent lc_returnBravo;
_deadline = diag_tickTime + 30;
waitUntil {sleep 0.2; !local lc_returnUnit || {diag_tickTime >= _deadline}};
INFO_3("[LCRETURN] moved %1 %2 %3",owner lc_returnUnit,lc_hcOwner,groupId group lc_returnUnit);
sleep 5;
[lc_returnUnit] joinSilent _alpha;
_alpha setGroupOwner 2;
_deadline = diag_tickTime + 30;
waitUntil {sleep 0.2; (local lc_returnUnit && {(lc_returnUnit getVariable ["uksf_telemetry_captureSerial", -1]) >= 0}) || {diag_tickTime >= _deadline}};
sleep 2;
INFO_5("[LCRETURN] done %1 %2 %3 %4 %5",netId lc_returnUnit,local lc_returnUnit,groupId _alpha,groupId lc_returnBravo,uksf_telemetry_runId);
