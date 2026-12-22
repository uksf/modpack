#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Telemetry participant on the server. Capture flushes and rotates the
        open spool. Every phase reports done. The producers' seal results
        settle the drain.

    Parameter(s):
        0: Phase <STRING>

    Return Value:
        None

    Example:
        ["capture"] call uksf_telemetry_fnc_lifecyclePhase
*/
params ["_phase"];

if (!isServer) exitWith {};

if (_phase isEqualTo "capture" && {missionNamespace getVariable [QGVAR(captureActive), false]}) then {
    call FUNC(captureFlush);
    "uksf" callExtension ["telemetryRotate", []];
};

[QEGVAR(lifecycle,report), ["telemetry", _phase, "done", ""]] call CBA_fnc_serverEvent;
