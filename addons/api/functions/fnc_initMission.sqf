#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Registers mission-scoped event handlers and starts the periodic
        server status push. Uses the lifecycle run id. First load is started
        from preStart. After an in-process mission restart, MPEnded has
        stopped the bridge — start it again here only in that case.

    Parameters:
        None

    Return Value:
        None

    Example:
        call uksf_api_fnc_initMission
*/

addMissionEventHandler ["ExtensionCallback", {
    params ["_name", "_function", "_data"];
    if (_name != "uksf") exitWith {};
    [_function, _data] call FUNC(handleCommand);
}];

GVAR(sessionId) = EGVAR(lifecycle,runId);
GVAR(missionEndedSent) = false;
INFO_1("Mission session: %1",GVAR(sessionId));

if (uiNamespace getVariable [QGVAR(needsStart), false]) then {
    uiNamespace setVariable [QGVAR(needsStart), false];
    call FUNC(start);
};

addMissionEventHandler ["MPEnded", {
    if ((missionNamespace getVariable [QEGVAR(lifecycle,commandStarted), false]) && {(missionNamespace getVariable [QEGVAR(lifecycle,goal), ""]) isEqualTo "shutdown"}) exitWith {
        TRACE_1("MPEnded skipped — lifecycle shutdown in progress",true);
    };

    [QGVAR(missionEnding)] call CBA_fnc_localEvent;
    [] call FUNC(sendMissionEnded);

    call FUNC(sendPerformance);

    EGVAR(common,fpsStore) = createHashMap;
    EGVAR(common,fpsStoreTimestamps) = createHashMap;

    call FUNC(stop);
}];

["mission_started", createHashMapFromArray [
    ["sessionId", GVAR(sessionId)],
    ["map", worldName],
    ["mission", missionName]
]] call FUNC(sendEvent);

GVAR(statusPerFrameHandler) = [{
    call FUNC(sendServerStatus);
}, 15, []] call CBA_fnc_addPerFrameHandler;

GVAR(performancePerFrameHandler) = [{
    call FUNC(sendPerformance);
}, 5, []] call CBA_fnc_addPerFrameHandler;

GVAR(lastPlayerEvent) = createHashMap;

{
    _x params ["_missionEvent", "_apiEvent"];
    addMissionEventHandler [_missionEvent, {
        params ["", "_uid", "_name", "", "", "_join"];
        if (_name isEqualTo "__SERVER__" || {_uid isEqualTo ""} || {((getUserInfo _join) param [7, false])} || {(_uid select [0, 2]) isEqualTo "HC"}) exitWith {};

        private _event = _thisArgs#0;
        private _key = format ["%1_%2", _event, _uid];
        private _lastTime = GVAR(lastPlayerEvent) getOrDefault [_key, -10];
        if (diag_tickTime - _lastTime < 5) exitWith {};
        GVAR(lastPlayerEvent) set [_key, diag_tickTime];

        [_event, createHashMapFromArray [
            ["sessionId", GVAR(sessionId)],
            ["name", _name],
            ["uid", _uid]
        ]] call FUNC(sendEvent);
    }, [_apiEvent]];
} forEach [["PlayerConnected", "player_connected"], ["PlayerDisconnected", "player_disconnected"]];
