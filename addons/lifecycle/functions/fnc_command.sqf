#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues the terminal command for the accepted goal and commits it.
        Shutdown sends mission_ended, then shutdown_stopping with the save
        outcome reported in the shutdown phase, then #shutdown, and never
        sends shutdown_saving without a staged body. An accepted #restart
        sends mission_ended; an end sends it when the mission has ended. A
        refused restart, or an end that never completes, locks the mission
        and keeps reporting. Every closing wait ends at
        uksf_lifecycle_phaseDeadlineAt on the elapsed-time clock. End and
        restart do not retry.

    Parameter(s):
        0: Mode, "enter" on shutdown-phase entry or "finish" when the phase
           is complete <STRING>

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
        diag_log text "[LC] event saveSkipped";
    };
    ["shutdown_saving"] call EFUNC(api,sendEvent);
    diag_log text "[LC] event shutdown_saving";
};

if (GVAR(commandStarted)) exitWith {};
GVAR(commandStarted) = true;

if (GVAR(goal) isEqualTo "shutdown") exitWith {
    diag_log text format ["[LC] closing budget %1", ((GVAR(phaseDeadlineAt) - diag_tickTime) max 0) min 10];
    private _seq = [] call EFUNC(api,sendMissionEnded);
    diag_log text "[LC] event mission_ended";
    [_seq, 10, {
        private _saveOutcome = ((GVAR(reports) getOrDefault ["shutdown", createHashMap]) getOrDefault ["persistence", ["", ""]]) select 1;
        private _stopping = ["shutdown_stopping", createHashMapFromArray [["saveOutcome", _saveOutcome]]] call EFUNC(api,sendEvent);
        diag_log text format ["[LC] event shutdown_stopping %1", _saveOutcome];
        [_stopping, 5, {
            diag_log text format ["[LC] command #shutdown %1", diag_tickTime];
            SERVER_COMMAND serverCommand "#shutdown";
        }, [], GVAR(phaseDeadlineAt)] call EFUNC(api,whenSent);
    }, [], GVAR(phaseDeadlineAt)] call EFUNC(api,whenSent);
};

if (GVAR(goal) isEqualTo "restart") then {
    if (SERVER_COMMAND serverCommand "#restart") then {
        diag_log text "[LC] command #restart";
        [] call EFUNC(api,sendMissionEnded);
    } else {
        GVAR(locked) = true;
        diag_log text "[LC] restart refused, locked";
    };
} else {
    diag_log text "[LC] command end";
    [] call BIS_fnc_endMissionServer;
};
if (GVAR(locked)) exitWith {};
[{
    params ["_args", "_idPFH"];
    if (!GVAR(ended) && {diag_tickTime < (_args select 0)}) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        diag_log text "[LC] end timeout, locked";
    };
}, 0, [(diag_tickTime + 5) min GVAR(phaseDeadlineAt)]] call CBA_fnc_addPerFrameHandler;
