#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Persistence participant. Capture snapshots frozen players and stages
        one body. A mission that is not loaded, or a capture that still has
        work at the cap, sends saveSkipped and publishes nothing. Shutdown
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
    call FUNC(snapshotPlayers);
    GVAR(staged) = false;
    private _generation = missionNamespace getVariable [QEGVAR(lifecycle,generation), 0];
    [{
        params ["_seq", "_callbackArgs", "_skipped"];
        _callbackArgs params ["_generation"];
        if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
        if ((missionNamespace getVariable [QEGVAR(lifecycle,phase), ""]) isNotEqualTo "capture") exitWith {
            GVAR(staged) = false;
        };
        if (_skipped) exitWith {
            GVAR(staged) = false;
            [QEGVAR(lifecycle,saveSkipped)] call CBA_fnc_serverEvent;
            ["capture", "failed", ""] call FUNC(lifecycleDelivered);
        };
        GVAR(staged) = true;
        ["capture", "done", ""] call FUNC(lifecycleDelivered);
    }, [_generation]] call FUNC(shutdownSave);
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
    private _seq = [false] call FUNC(saveData);
    if (_seq > 0) then {
        [QEGVAR(lifecycle,saveSubmitted)] call CBA_fnc_serverEvent;
    };
    [_seq, 120, {
        params ["_outcome"];
        if (_outcome isEqualTo "delivered") then {
            GVAR(missionSaved) = true;
            ["shutdown", "done", "delivered"] call FUNC(lifecycleDelivered);
        } else {
            GVAR(missionSaved) = false;
            ["shutdown", "failed", _outcome] call FUNC(lifecycleDelivered);
        };
    }] call FUNC(waitForDelivery);
};

[_phase, "done", ""] call FUNC(lifecycleDelivered);
