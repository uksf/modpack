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
    GVAR(flushUntil) = diag_tickTime + _deadline;
    GVAR(drainGen) = (missionNamespace getVariable [QGVAR(drainGen), 0]) + 1;
    private _gen = GVAR(drainGen);
    private _roster = [[1, "", "server", 2]];
    {
        _x params ["_uid", "_owner", "_role"];
        if (_role in ["player", "hc"]) then {
            private _known = GVAR(admitted) getOrDefault [_owner, []];
            if (_known isNotEqualTo []) then {
                private _producerId = _known select 0;
                if (isNil {GVAR(admitState) get _producerId}) then {
                    _roster pushBack [_producerId, _uid, _role, _owner];
                };
            };
        };
    } forEach _members;
    GVAR(drainRoster) = _roster;
    GVAR(drainReceipts) = [];
    GVAR(drainFailedIds) = [];
    GVAR(drainFailed) = false;
    GVAR(drainReported) = false;
    GVAR(readySent) = [];
    [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
    if (_roster isEqualTo []) exitWith {
        GVAR(drainReported) = true;
        GVAR(drainFailed) = true;
        [QEGVAR(lifecycle,report), ["telemetry", "drain", "failed", ""]] call CBA_fnc_serverEvent;
    };
    private _releaseAt = diag_tickTime + _hold;
    [{
        params ["_args", "_idPFH"];
        _args params ["_releaseAt", "_gen", "_roster"];
        if (GVAR(drainGen) isNotEqualTo _gen || {(missionNamespace getVariable [QEGVAR(lifecycle,phase), ""]) isNotEqualTo "drain"}) exitWith {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
        };
        if (diag_tickTime < _releaseAt) exitWith {};
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        {
            _x params ["", "_uid", "_role"];
            if (_role isEqualTo "player" && {_uid isNotEqualTo ""} && {GVAR(readySent) find _uid < 0}) then {
                GVAR(readySent) pushBack _uid;
                [QEGVAR(lifecycle,playerReady), ["telemetry", _uid]] call CBA_fnc_serverEvent;
            };
        } forEach _roster;
    }, 0.1, [_releaseAt, _gen, _roster]] call CBA_fnc_addPerFrameHandler;
};

if (_phase isEqualTo "drain") then {
    GVAR(phaseHold) = 0;
    [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
};

[QEGVAR(lifecycle,report), ["telemetry", _phase, "done", ""]] call CBA_fnc_serverEvent;
