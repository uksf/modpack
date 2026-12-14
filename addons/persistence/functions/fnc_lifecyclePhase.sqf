#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Persistence participant. Capture snapshots frozen players and stages
        one body. A mission that is not loaded sends saveSkipped; a capture
        with work remaining at its cap stages a partial body. Shutdown
        submits the staged body and reports done only for a matching receipt.
        Any other outcome is failed and the token is that outcome.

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
        ["capture", "", "shutdown", 60, 0, []] call uksf_persistence_fnc_lifecyclePhase
*/
params ["_phase", "_runId", "_goal", "_deadline", "_hold", "_members"];

if (!isServer) exitWith {};
private _silent = missionNamespace getVariable [QEGVAR(lifecycle,silent), []];
if ("persistence" in _silent) exitWith {};

if (_phase isEqualTo "capture") exitWith {
    if !(missionNamespace getVariable [QGVAR(loaded), false]) exitWith {
        [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        ["capture", "done", ""] call FUNC(lifecycleDelivered);
    };
    GVAR(captureMembers) = _members;
    [_members] call FUNC(snapshotPlayers);
    GVAR(staged) = false;
    GVAR(captureResolved) = false;
    GVAR(stagedPayload) = nil;
    GVAR(stagedProfile) = nil;
    GVAR(stagedPartial) = false;
    private _resolveAt = missionNamespace getVariable [QEGVAR(lifecycle,phaseDeadlineAt), diag_tickTime + (_deadline max 0.1)];
    if (diag_tickTime >= _resolveAt) exitWith {
        GVAR(captureResolved) = true;
        GVAR(staged) = false;
        [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        ["capture", "failed", ""] call FUNC(lifecycleDelivered);
    };
    [{
        params ["_args", "_idPFH"];
        if (GVAR(captureResolved)) exitWith {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
        };
        if (diag_tickTime < (_args select 0)) exitWith {};
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        if (GVAR(captureResolved)) exitWith {};
        GVAR(captureResolved) = true;
        GVAR(staged) = false;
        [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        ["capture", "failed", ""] call FUNC(lifecycleDelivered);
    }, 0.2, [_resolveAt]] call CBA_fnc_addPerFrameHandler;
    [{
        params ["_seq", "_callbackArgs", "_partial"];
        if (GVAR(captureResolved)) exitWith {};
        GVAR(captureResolved) = true;
        private _cutoff = missionNamespace getVariable [QEGVAR(lifecycle,phaseDeadlineAt), 1e12];
        private _phaseName = missionNamespace getVariable [QEGVAR(lifecycle,phase), ""];
        if (diag_tickTime >= _cutoff || {_phaseName isNotEqualTo "capture"}) exitWith {
            GVAR(staged) = false;
            if (_phaseName isEqualTo "capture") then {
                [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
                ["capture", "failed", ""] call FUNC(lifecycleDelivered);
            };
        };
        private _frozenUids = GVAR(captureMembers) select {_x#2 isEqualTo "player"} apply {_x#0};
        private _held = createHashMap;
        {
            if !(_x in _frozenUids) then {
                _held set [_x, GVAR(dataNamespace) getVariable [_x, []]];
                GVAR(dataNamespace) setVariable [_x, nil];
            };
        } forEach GVAR(playerUids);
        GVAR(stagedPartial) = _partial;
        GVAR(stagedPayload) = [_partial, GVAR(captureMembers)] call FUNC(sessionPayload);
        GVAR(stagedProfile) = [GVAR(dataNamespace)] call CBA_fnc_serializeNamespace;
        {
            GVAR(dataNamespace) setVariable [_x, _y];
        } forEach _held;
        _cutoff = missionNamespace getVariable [QEGVAR(lifecycle,phaseDeadlineAt), 1e12];
        _phaseName = missionNamespace getVariable [QEGVAR(lifecycle,phase), ""];
        if (diag_tickTime >= _cutoff || {_phaseName isNotEqualTo "capture"}) exitWith {
            GVAR(staged) = false;
            GVAR(stagedPayload) = nil;
            GVAR(stagedProfile) = nil;
            GVAR(stagedPartial) = false;
            [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
            ["capture", "failed", ""] call FUNC(lifecycleDelivered);
        };
        GVAR(staged) = true;
        ["capture", "done", ""] call FUNC(lifecycleDelivered);
    }, []] call FUNC(shutdownSave);
};

if (_phase isEqualTo "drain") exitWith {
    ["drain", "done", ""] call FUNC(lifecycleDelivered);
};

if (_phase isEqualTo "shutdown") exitWith {
    if !(missionNamespace getVariable [QGVAR(loaded), false] && {missionNamespace getVariable [QGVAR(staged), false]}) exitWith {
        if !(missionNamespace getVariable [QEGVAR(lifecycle,saveSkipped), false]) then {
            [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        };
        ["shutdown", "failed", "unsent"] call FUNC(lifecycleDelivered);
    };
    private _partial = missionNamespace getVariable [QGVAR(stagedPartial), false];
    GVAR(terminalSubmit) = true;
    private _seq = [_partial] call FUNC(saveData);
    GVAR(terminalSubmit) = false;
    if (_seq > 0) then {
        [QEGVAR(lifecycle,saveSubmitted)] call CBA_fnc_serverEvent;
    };
    private _deliveryBudget = 120;
    private _deliveryAt = -1;
    if (!isNil QEGVAR(lifecycle,phaseDeadlineAt)) then {
        _deliveryAt = EGVAR(lifecycle,phaseDeadlineAt);
        _deliveryBudget = (_deliveryAt - diag_tickTime) max 0;
    };
    if (_deliveryBudget <= 0) exitWith {
        GVAR(missionSaved) = false;
        diag_log text "[LC] delivery nowait";
        ["shutdown", "failed", "timeout"] call FUNC(lifecycleDelivered);
    };
    [_seq, _deliveryBudget, {
        params ["_outcome", "_callbackArgs"];
        _callbackArgs params ["_partial"];
        private _cutoff = missionNamespace getVariable [QEGVAR(lifecycle,phaseDeadlineAt), 1e12];
        if (diag_tickTime >= _cutoff) then {
            _outcome = "timeout";
        };
        private _reportedOutcome = if (_outcome isEqualTo "delivered" && {_partial}) then {"partial"} else {_outcome};
        diag_log text format ["Shutdown save outcome: %1", _reportedOutcome];
        if (_outcome isEqualTo "delivered") then {
            GVAR(missionSaved) = true;
            ["shutdown", "done", "delivered"] call FUNC(lifecycleDelivered);
        } else {
            GVAR(missionSaved) = false;
            ["shutdown", "failed", _outcome] call FUNC(lifecycleDelivered);
        };
    }, [_partial], _deliveryAt] call FUNC(waitForDelivery);
};

[_phase, "done", ""] call FUNC(lifecycleDelivered);
