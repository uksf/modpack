if (!isServer) exitWith {};
waitUntil {sleep 0.5; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _group = createGroup west;
private _casualty = _group createUnit ["B_Soldier_F", [3280, 3280, 0], [], 0, "NONE"];
_casualty disableAI "MOVE";
sleep 5;
isNil {
    diag_log text format ["[LCEND] ending %1 %2", netId _casualty, uksf_telemetry_runId];
    _casualty setDamage 1;
    ["END1", true] call BIS_fnc_endMissionServer;
};
