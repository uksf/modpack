#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues the terminal command for the accepted goal. Shutdown sends
        mission_ended, then shutdown_stopping with the unread persistence
        token, then #shutdown. End and restart do not retry. A false restart,
        or no mission end within 5 s, locks play.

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
    GVAR(savingSent) = true;
    ["shutdown_saving"] call EFUNC(api,sendEvent);
    diag_log text "[LC] event shutdown_saving";
};

if (GVAR(commandStarted)) exitWith {};
GVAR(commandStarted) = true;

if (GVAR(goal) isEqualTo "shutdown") exitWith {
    private _remaining = 0;
    if (!isNil QGVAR(phaseDeadlineAt)) then {
        _remaining = (GVAR(phaseDeadlineAt) - diag_tickTime) max 0;
    };
    private _endedBudget = _remaining min 10;
    _remaining = (_remaining - _endedBudget) max 0;
    private _stoppingBudget = _remaining min 5;
    diag_log text format ["[LC] closing budget %1 %2", _endedBudget, _stoppingBudget];
    private _seq = [] call EFUNC(api,sendMissionEnded);
    diag_log text "[LC] event mission_ended";
    [_seq, _endedBudget, {
        params ["", "_stoppingBudget"];
        private _stopping = ["shutdown_stopping", createHashMapFromArray [["saveOutcome", GVAR(saveOutcome)]]] call EFUNC(api,sendEvent);
        diag_log text format ["[LC] event shutdown_stopping %1", GVAR(saveOutcome)];
        [_stopping, _stoppingBudget, {
            GVAR(shutdownAt) = diag_tickTime;
            diag_log text format ["[LC] command #shutdown %1", GVAR(shutdownAt)];
            SERVER_COMMAND serverCommand "#shutdown";
        }] call EFUNC(api,whenSent);
    }, _stoppingBudget] call EFUNC(api,whenSent);
};

if (GVAR(goal) isEqualTo "restart") then {
    if !(SERVER_COMMAND serverCommand "#restart") exitWith {
        GVAR(locked) = true;
        diag_log text "[LC] restart refused, locked";
    };
    diag_log text "[LC] command #restart";
} else {
    diag_log text "[LC] command end";
    [] call BIS_fnc_endMissionServer;
};

[{
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        diag_log text "[LC] end timeout, locked";
    };
}, [], 5] call CBA_fnc_waitAndExecute;
