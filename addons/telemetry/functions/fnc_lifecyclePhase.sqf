#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Telemetry participant. Capture flushes and rotates the open spool.
        Shutdown drain seals every admitted producer and reports when each
        seal result has arrived. End and restart seal locally and report
        done without waiting for upload. A name in uksf_lifecycle_silent
        does not report.

    Parameter(s):
        0: Phase <STRING>
        1: Run id <STRING>
        2: Goal <STRING>
        3: Deadline seconds <NUMBER>
        4: Hold seconds <NUMBER>
        5: Frozen members <ARRAY>

    Return Value:
        None

    Example:
        ["drain", "", "shutdown", 45, 30, []] call uksf_telemetry_fnc_lifecyclePhase
*/
params ["_phase", "_runId", "_goal", "_deadline", "_hold", "_members"];

if (!isServer) exitWith {};
private _silent = missionNamespace getVariable [QEGVAR(lifecycle,silent), []];
if ("telemetry" in _silent) exitWith {};

if (_phase isEqualTo "capture" && {missionNamespace getVariable [QGVAR(captureActive), false]}) then {
    call FUNC(captureFlush);
    "uksf" callExtension ["telemetryRotate", []];
};

if (_phase isEqualTo "drain" && {_goal isEqualTo "shutdown"}) exitWith {
    GVAR(phaseHold) = _hold;
    GVAR(drainPending) = +(keys GVAR(admitState));
    GVAR(drainPending) pushBackUnique 1;
    GVAR(drainSealed) = [];
    GVAR(drainFailed) = false;
    GVAR(readySent) = [];
    [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
    [{
        params ["_members"];
        if ((missionNamespace getVariable [QEGVAR(lifecycle,phase), ""]) isNotEqualTo "drain") exitWith {};
        {
            _x params ["_uid", "", "_role"];
            if (_role isEqualTo "player" && {!(_uid in GVAR(readySent))}) then {
                GVAR(readySent) pushBack _uid;
                [QEGVAR(lifecycle,playerReady), ["telemetry", _uid]] call CBA_fnc_serverEvent;
            };
        } forEach _members;
    }, [_members], _hold] call CBA_fnc_waitAndExecute;
};

if (_phase isEqualTo "drain") then {
    GVAR(phaseHold) = 0;
    [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
};

[QEGVAR(lifecycle,report), ["telemetry", _phase, "done", ""]] call CBA_fnc_serverEvent;
