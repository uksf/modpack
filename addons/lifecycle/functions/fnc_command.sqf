#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues the terminal command for the accepted goal. Shutdown sends
        mission_ended, then shutdown_stopping, then #shutdown, and never
        sends shutdown_saving without a staged body. End and restart send
        mission_ended before their engine commands. Closing waits use only
        the time left until uksf_lifecycle_phaseDeadlineAt and do not start
        after it. End and restart do not retry.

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
    GVAR(savingSent) = true;
    ["shutdown_saving"] call EFUNC(api,sendEvent);
    diag_log text "[LC] event shutdown_saving";
};

if (GVAR(commandStarted)) exitWith {};
GVAR(commandStarted) = true;

private _fnc_left = {
    if (isNil QGVAR(phaseDeadlineAt)) exitWith {0};
    (GVAR(phaseDeadlineAt) - diag_tickTime) max 0
};

if (GVAR(goal) isEqualTo "shutdown") exitWith {
    private _endedAt = if (isNil QGVAR(phaseDeadlineAt)) then {-1} else {GVAR(phaseDeadlineAt)};
    private _endedBudget = (call _fnc_left) min 10;
    diag_log text format ["[LC] closing budget %1", _endedBudget];
    private _seq = [] call EFUNC(api,sendMissionEnded);
    diag_log text "[LC] event mission_ended";
    if (_endedBudget <= 0) then {
        diag_log text "[LC] closing nowait mission_ended";
    };
    [_seq, _endedBudget, {
        private _left = 0;
        private _stoppingAt = if (isNil QGVAR(phaseDeadlineAt)) then {-1} else {GVAR(phaseDeadlineAt)};
        if (!isNil QGVAR(phaseDeadlineAt)) then {
            _left = (GVAR(phaseDeadlineAt) - diag_tickTime) max 0;
        };
        private _stoppingBudget = _left min 5;
        private _stopping = ["shutdown_stopping", createHashMapFromArray [["saveOutcome", GVAR(saveOutcome)]]] call EFUNC(api,sendEvent);
        diag_log text format ["[LC] event shutdown_stopping %1", GVAR(saveOutcome)];
        if (_stoppingBudget <= 0) then {
            diag_log text "[LC] closing nowait shutdown_stopping";
        };
        [_stopping, _stoppingBudget, {
            GVAR(shutdownAt) = diag_tickTime;
            diag_log text format ["[LC] command #shutdown %1", GVAR(shutdownAt)];
            SERVER_COMMAND serverCommand "#shutdown";
        }, [], _stoppingAt] call EFUNC(api,whenSent);
    }, [], _endedAt] call EFUNC(api,whenSent);
};

[] call EFUNC(api,sendMissionEnded);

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

private _endBudget = (call _fnc_left) min 5;
if (_endBudget < 0.5) exitWith {
    diag_log text "[LC] closing nowait end";
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        diag_log text "[LC] end timeout, locked";
    };
};
[{
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        diag_log text "[LC] end timeout, locked";
    };
}, [], _endBudget] call CBA_fnc_waitAndExecute;
