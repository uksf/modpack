#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Start the server producer and admit every connected machine. The run id is uksf_lifecycle_runId. An empty id does not start capture. A call after seal does nothing.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_admitBegin
*/
if (!isServer) exitWith {};
if (missionNamespace getVariable [QGVAR(sealStarted), false]) exitWith {};

private _runId = missionNamespace getVariable [QEGVAR(lifecycle,runId), ""];
if (_runId isEqualTo "") exitWith {
    diag_log text "[uksf_telemetry] Admission skipped: no lifecycle run id";
};

GVAR(runId) = _runId;
GVAR(nextProducer) = 2;
private _started = [_runId, 1, "server"] call FUNC(captureStart);
if (!_started && {GVAR(openRetryId) < 0} && {!(missionNamespace getVariable [QGVAR(captureActive), false])}) then {
    diag_log text "[uksf_telemetry] Server capture did not open";
};
