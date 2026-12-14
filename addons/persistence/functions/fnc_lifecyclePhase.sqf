#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Persistence participant. Capture samples the frozen members and stages
        one body and one deep-copied profile in the same frame, so later edits
        to live persistence arrays reach neither. Both keep every stored player record. A
        mission that is not loaded sends saveSkipped; a capture with work
        remaining at its cap stages a partial body. A capture that finishes
        after the phase deadline or after the phase has moved on stages
        nothing and reports nothing; the phase expiry decides. Shutdown
        submits the staged body and reports done only for a matching receipt.
        Any other outcome is failed and the token is that outcome.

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
if ("persistence" in (missionNamespace getVariable [QEGVAR(lifecycle,silent), []])) exitWith {};

if (_phase isEqualTo "capture") exitWith {
    if !(missionNamespace getVariable [QGVAR(loaded), false]) exitWith {
        [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        ["capture", "done", ""] call FUNC(lifecycleDelivered);
    };
    [_members] call FUNC(snapshotPlayers);
    GVAR(staged) = false;
    GVAR(stagedPayload) = nil;
    GVAR(stagedProfile) = nil;
    GVAR(stagedPartial) = false;
    [{
        params ["", "", "_partial"];
        if (diag_tickTime >= EGVAR(lifecycle,phaseDeadlineAt) || {EGVAR(lifecycle,phase) isNotEqualTo "capture"}) exitWith {
            diag_log text "[LC] capture finished after cutoff";
        };
        GVAR(stagedPartial) = _partial;
        GVAR(stagedPayload) = [_partial] call FUNC(sessionPayload);
        GVAR(stagedProfile) = +([GVAR(dataNamespace)] call CBA_fnc_serializeNamespace);
        GVAR(staged) = true;
        ["capture", "done", ""] call FUNC(lifecycleDelivered);
    }, []] call FUNC(shutdownSave);
};

if (_phase isEqualTo "shutdown") exitWith {
    if !(missionNamespace getVariable [QGVAR(loaded), false] && {missionNamespace getVariable [QGVAR(staged), false]}) exitWith {
        if !(missionNamespace getVariable [QEGVAR(lifecycle,saveSkipped), false]) then {
            [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
        };
        ["shutdown", "failed", "unsent"] call FUNC(lifecycleDelivered);
    };
    private _partial = GVAR(stagedPartial);
    GVAR(terminalSubmit) = true;
    private _seq = [_partial] call FUNC(saveData);
    GVAR(terminalSubmit) = false;
    if (_seq > 0) then {
        [QEGVAR(lifecycle,saveSubmitted)] call CBA_fnc_serverEvent;
    };
    [_seq, _deadline, {
        params ["_outcome", "_partial"];
        diag_log text format ["Shutdown save outcome: %1", [_outcome, "partial"] select (_outcome isEqualTo "delivered" && {_partial})];
        GVAR(missionSaved) = _outcome isEqualTo "delivered";
        if (GVAR(missionSaved)) then {
            ["shutdown", "done", "delivered"] call FUNC(lifecycleDelivered);
        } else {
            ["shutdown", "failed", _outcome] call FUNC(lifecycleDelivered);
        };
    }, _partial, EGVAR(lifecycle,phaseDeadlineAt)] call EFUNC(api,whenSent);
};

[_phase, "done", ""] call FUNC(lifecycleDelivered);
