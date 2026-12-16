#define PREFIX lc
#define COMPONENT staging
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
addMissionEventHandler ["HandleDisconnect", {
    params ["_unit", "", "_uid"];
    private _inPlay = _unit getVariable ["uksf_persistence_inPlay", false];
    private _admitted = _uid in (missionNamespace getVariable ["uksf_persistence_admittedUids", []]);
    INFO_3("[LCSTAGE] disconnect %1 in-play %2 admitted %3",_uid,_inPlay,_admitted);
    false
}];
private _deadline = diag_tickTime + 180;
waitUntil {
    sleep 0.1;
    (allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}}) >= 0 || {diag_tickTime >= _deadline}
};
private _index = allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}};
if (_index >= 0) then {INFO_1("[LCSTAGE] spawned %1",getPlayerUID (allPlayers select _index))};
