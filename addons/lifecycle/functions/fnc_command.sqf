#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues the terminal command for the accepted goal and commits it.
        Shutdown sends mission_ended, then shutdown_stopping with the save
        outcome reported in the shutdown phase, then #shutdown, and never
        sends shutdown_saving without a staged body. Entry also sends
        shutdown_delivering when the save was already submitted. An accepted
        #restart sends mission_ended; an end sends it when the mission has
        ended. A refused restart or #shutdown, or an end that never
        completes, locks the mission and keeps reporting; a refused #shutdown
        is issued again by the next shutdown request. Every closing wait ends at
        uksf_lifecycle_phaseDeadlineAt on the elapsed-time clock. End and
        restart do not retry.

    Parameter(s):
        0: Mode, "enter" on shutdown-phase entry, "finish" when the phase
           is complete, or "shutdown" to issue #shutdown <STRING>

    Return Value:
        None

    Example:
        ["finish"] call uksf_lifecycle_fnc_command
*/
params [["_mode", "finish", [""]]];

if (_mode isEqualTo "enter") exitWith {
    if (GVAR(goal) isNotEqualTo "shutdown" || {GVAR(saveSkipped)}) exitWith {};
    if !(missionNamespace getVariable [QEGVAR(persistence,staged), false]) exitWith {
        GVAR(saveSkipped) = true;
        WARNING("event saveSkipped");
    };
    ["shutdown_saving"] call EFUNC(api,sendEvent);
    INFO("event shutdown_saving");
    if (GVAR(saveSubmitted)) then {
        ["shutdown_delivering"] call EFUNC(api,sendEvent);
        INFO("event shutdown_delivering");
    };
};

if (_mode isEqualTo "shutdown") exitWith {
    if (SERVER_COMMAND serverCommand "#shutdown") exitWith {
        INFO_1("command #shutdown %1",diag_tickTime);
    };
    GVAR(locked) = true;
    ERROR("shutdown refused: locked");
};

if (GVAR(commandStarted)) exitWith {};
GVAR(commandStarted) = true;

if (GVAR(goal) isEqualTo "shutdown") exitWith {
    INFO_1("closing budget %1",((GVAR(phaseDeadlineAt) - diag_tickTime) max 0) min 10);
    private _seq = [] call EFUNC(api,sendMissionEnded);
    INFO("event mission_ended");
    [_seq, 10, {
        private _saveOutcome = ((GVAR(reports) getOrDefault ["shutdown", createHashMap]) getOrDefault ["persistence", ["", ""]]) select 1;
        private _stopping = ["shutdown_stopping", createHashMapFromArray [["saveOutcome", _saveOutcome]]] call EFUNC(api,sendEvent);
        INFO_1("event shutdown_stopping %1",_saveOutcome);
        [_stopping, 5, {
            ["shutdown"] call FUNC(command);
        }, [], GVAR(phaseDeadlineAt)] call EFUNC(api,whenSent);
    }, [], GVAR(phaseDeadlineAt)] call EFUNC(api,whenSent);
};

if (GVAR(goal) isEqualTo "restart") then {
    if (SERVER_COMMAND serverCommand "#restart") then {
        INFO("command #restart");
        [] call EFUNC(api,sendMissionEnded);
    } else {
        GVAR(locked) = true;
        ERROR("restart refused: locked");
    };
} else {
    INFO("command end");
    [] call BIS_fnc_endMissionServer;
};
if (GVAR(locked)) exitWith {};
[{
    params ["_args", "_idPFH"];
    if (!GVAR(ended) && {diag_tickTime < (_args select 0)}) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        ERROR("end timeout: locked");
    };
}, 0, [(diag_tickTime + 5) min GVAR(phaseDeadlineAt)]] call CBA_fnc_addPerFrameHandler;
