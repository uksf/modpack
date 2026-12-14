#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Telemetry participant on the server. Capture flushes and rotates the
        open spool. Every phase but drain reports done; the drain result is
        the per-producer seal results that the lifecycle drain records. A
        name in uksf_lifecycle_silent does not report.

    Parameter(s):
        0: Phase <STRING>

    Return Value:
        None

    Example:
        ["capture"] call uksf_telemetry_fnc_lifecyclePhase
*/
params ["_phase"];

if (!isServer) exitWith {};
if ("telemetry" in (missionNamespace getVariable [QEGVAR(lifecycle,silent), []])) exitWith {};

if (_phase isEqualTo "capture" && {missionNamespace getVariable [QGVAR(captureActive), false]}) then {
    call FUNC(captureFlush);
    "uksf" callExtension ["telemetryRotate", []];
};

if (_phase isEqualTo "drain") exitWith {};
[QEGVAR(lifecycle,report), ["telemetry", _phase, "done", ""]] call CBA_fnc_serverEvent;
