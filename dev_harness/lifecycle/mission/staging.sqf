if (!isServer) exitWith {};
addMissionEventHandler ["HandleDisconnect", {
    params ["_unit", "", "_uid"];
    diag_log text format ["[LCSTAGE] disconnect %1 in-play %2 admitted %3", _uid, _unit getVariable ["uksf_persistence_inPlay", false], _uid in (missionNamespace getVariable ["uksf_persistence_admittedUids", []])];
    false
}];
private _deadline = diag_tickTime + 180;
waitUntil {
    sleep 0.1;
    (allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}}) >= 0 || {diag_tickTime >= _deadline}
};
private _index = allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}};
if (_index >= 0) then {diag_log text format ["[LCSTAGE] spawned %1", getPlayerUID (allPlayers select _index)]};
