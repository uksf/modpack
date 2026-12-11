#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Start the server producer and admit every connected machine.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_admitBegin
*/
if (!isServer) exitWith {};

private _runId = missionNamespace getVariable [QEGVAR(api,sessionId), ""];
if (_runId isEqualTo "") exitWith {
    diag_log text "[uksf_telemetry] Admission skipped: no API session id";
};

GVAR(runId) = _runId;
GVAR(nextProducer) = 2;
[_runId, 1, "server"] call FUNC(captureStart);

addMissionEventHandler ["PlayerConnected", {call FUNC(admitJoin)}];
addMissionEventHandler ["PlayerDisconnected", {_this call FUNC(admitLeave)}];

if (GVAR(admitWatchId) < 0) then {
    GVAR(admitWatchId) = [FUNC(admitWatch), 0.5, []] call CBA_fnc_addPerFrameHandler;
};

{
    private _owner = owner _x;
    [_owner, getPlayerUID _x, name _x] call FUNC(admitOwner);
} forEach (allPlayers + (entities "HeadlessClient_F" - allPlayers));
