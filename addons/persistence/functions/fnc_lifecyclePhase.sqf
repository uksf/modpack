#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Persistence participant. Capture samples the frozen members and stages
        one body and one deep-copied profile in the same frame, so later edits
        to live persistence arrays reach neither. Both keep every stored
        player record. A mission that is not loaded logs a skipped save, so
        its world never replaces the stored save. A capture reports working
        while it runs and done when it ends, so the capture phase stays open
        past its deadline until then. Shutdown reports working submitted when
        the staged body is queued, then done delivered, done unsaved, or
        failed with the outcome.

    Parameter(s):
        0: Phase <STRING>
        1: Run id <STRING>
        2: Goal <STRING>
        3: Deadline seconds <NUMBER>
        4: Release seconds <NUMBER>
        5: Frozen members [[uid, owner, join id], ...] <ARRAY>

    Return Value:
        None

    Example:
        ["capture", "", "shutdown", 60, 0, []] call uksf_persistence_fnc_lifecyclePhase
*/
params ["_phase", "_runId", "_goal", "_deadline", "_hold", "_members"];

if (!isServer) exitWith {};

private _fnc_skip = {
    if (GVAR(saveSkipped)) exitWith {};
    GVAR(saveSkipped) = true;
    WARNING("save skipped");
};

if (_phase isEqualTo "capture") exitWith {
    if (!GVAR(dataSaved) || {!(missionNamespace getVariable [QGVAR(loaded), false])}) exitWith {
        call _fnc_skip;
        [QEGVAR(lifecycle,report), ["persistence", "capture", "done", ""]] call CBA_fnc_serverEvent;
    };
    [_members] call FUNC(snapshotPlayers);
    {
        private _marker = createVehicle [QGVAR(markerAmmo), _x, [], 0, "CAN_COLLIDE"];
        GVAR(persistenceMarkers) pushBack _marker;
    } forEach (values GVAR(disconnectedPlayerPositions));
    GVAR(staged) = false;
    GVAR(stagedPayload) = nil;
    GVAR(stagedProfile) = nil;
    GVAR(capturing) = true;
    [QEGVAR(lifecycle,report), ["persistence", "capture", "working", ""]] call CBA_fnc_serverEvent;
    [{
        GVAR(stagedPayload) = call FUNC(sessionPayload);
        GVAR(stagedProfile) = +([GVAR(dataNamespace)] call CBA_fnc_serializeNamespace);
        GVAR(staged) = true;
        [QEGVAR(lifecycle,report), ["persistence", "capture", "done", ""]] call CBA_fnc_serverEvent;
        GVAR(capturing) = false;
    }, {
        [QEGVAR(lifecycle,report), ["persistence", "capture", "failed", "error"]] call CBA_fnc_serverEvent;
        GVAR(capturing) = false;
    }] call FUNC(shutdownSave);
};

if (_phase isEqualTo "shutdown") exitWith {
    if (!GVAR(dataSaved)) exitWith {
        [QEGVAR(lifecycle,report), ["persistence", "shutdown", "done", "unsaved"]] call CBA_fnc_serverEvent;
    };
    if !(missionNamespace getVariable [QGVAR(loaded), false]) exitWith {
        [QEGVAR(lifecycle,report), ["persistence", "shutdown", "done", "unsaved"]] call CBA_fnc_serverEvent;
    };
    if !(missionNamespace getVariable [QGVAR(staged), false]) exitWith {
        call _fnc_skip;
        [QEGVAR(lifecycle,report), ["persistence", "shutdown", "failed", "unsent"]] call CBA_fnc_serverEvent;
    };
    GVAR(terminalSubmit) = true;
    private _seq = call FUNC(saveData);
    GVAR(terminalSubmit) = false;
    if (_seq > 0) then {
        [QEGVAR(lifecycle,report), ["persistence", "shutdown", "working", "submitted"]] call CBA_fnc_serverEvent;
    };
    [_seq, _deadline, {
        params ["_outcome"];
        GVAR(missionSaved) = _outcome isEqualTo "delivered";
        if (GVAR(missionSaved)) then {
            INFO_1("Shutdown save outcome: %1",_outcome);
            [QEGVAR(lifecycle,report), ["persistence", "shutdown", "done", "delivered"]] call CBA_fnc_serverEvent;
        } else {
            ERROR_1("Shutdown save outcome: %1",_outcome);
            [QEGVAR(lifecycle,report), ["persistence", "shutdown", "failed", _outcome]] call CBA_fnc_serverEvent;
        };
    }, [], EGVAR(lifecycle,phaseDeadlineAt)] call EFUNC(api,whenSent);
};

[QEGVAR(lifecycle,report), ["persistence", _phase, "done", ""]] call CBA_fnc_serverEvent;
