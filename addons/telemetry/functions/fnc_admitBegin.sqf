#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Start the server producer. The run id is uksf_lifecycle_runId. An empty id does not start capture. A busy or timed-out open is retried after one second. A call after seal, or while capture runs, does nothing. Clients are admitted when their hello arrives while server capture runs.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_admitBegin
*/
if (!isServer || {GVAR(sealStarted)} || {GVAR(captureActive)}) exitWith {};

private _runId = missionNamespace getVariable [QEGVAR(lifecycle,runId), ""];
if (_runId isEqualTo "") exitWith {
    diag_log text "[UKSF telemetry] Admission skipped: no lifecycle run id";
};

GVAR(runId) = _runId;
GVAR(nextProducer) = 2;
private _result = [_runId, 1, "server"] call FUNC(captureStart);
if (_result in ["error: busy", "error: timeout"]) exitWith {
    [FUNC(admitBegin), [], 1] call CBA_fnc_waitAndExecute;
};
if (_result isNotEqualTo "ok") then {
    diag_log text format ["[UKSF telemetry] Server capture did not open: %1", _result];
};
