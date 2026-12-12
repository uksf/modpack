#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

GVAR(participants) = ["persistence", "telemetry"];
GVAR(registered) = [];
GVAR(runId) = call CBA_fnc_createUUID;
missionNamespace setVariable [QEGVAR(api,sessionId), GVAR(runId)];
GVAR(generation) = 0;
GVAR(admitting) = false;
GVAR(locked) = false;
GVAR(goal) = "";
GVAR(phase) = "";
GVAR(phaseToken) = 0;
GVAR(reports) = createHashMap;
GVAR(members) = [];
GVAR(gone) = [];
GVAR(ready) = createHashMap;
GVAR(kicked) = [];
GVAR(saveSkipped) = false;
GVAR(saveOutcome) = "";
GVAR(captureClosed) = false;
GVAR(commandStarted) = false;
GVAR(endingSent) = false;
GVAR(ended) = false;
GVAR(hold) = 0;

if (isServer) then {
    [QGVAR(report), {["report", _this] call FUNC(phase)}] call CBA_fnc_addEventHandler;
    [QGVAR(playerReady), {["ready", _this] call FUNC(drain)}] call CBA_fnc_addEventHandler;
    [QGVAR(playerGone), {
        params ["_uid"];
        ["gone", [_uid]] call FUNC(drain);
    }] call CBA_fnc_addEventHandler;
    [QGVAR(loaded), {call FUNC(loaded)}] call CBA_fnc_addEventHandler;
    [QGVAR(saveSubmitted), {
        if (GVAR(goal) isEqualTo "shutdown") then {
            ["shutdown_delivering"] call EFUNC(api,sendEvent);
            diag_log text "[LC] event shutdown_delivering";
        };
    }] call CBA_fnc_addEventHandler;
    [QGVAR(saveSkipped), {
        GVAR(saveSkipped) = true;
        diag_log text "[LC] event saveSkipped";
    }] call CBA_fnc_addEventHandler;
    [QGVAR(request), {call FUNC(request)}] call CBA_fnc_addEventHandler;

    addMissionEventHandler ["MPEnded", {
        GVAR(ended) = true;
        diag_log text "[LC] MPEnded";
    }];
};

[QGVAR(phase), {
    params ["_phase", "_runId", "_goal"];
    if (!hasInterface || {_phase isNotEqualTo "admitStop"} || {_goal isNotEqualTo "shutdown"}) exitWith {};
    [QEGVAR(common,textTiles), [parseText format ["<t align = 'center' size = '1.6' color = '#00FF00'>Server Shutdown Started</t>"], [0.25, 0.5, 0.5, 0.07], [1, 1], 5]] call CBA_fnc_localEvent;
}] call CBA_fnc_addEventHandler;

ADDON = true;
