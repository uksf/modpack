uksf_dev_resultPosted = true;

[] spawn {
    private _checks = createHashMap;
    private _fnc_set = {
        params ["_name", "_pass", "_detail"];
        _checks set [_name, [_pass, _detail]];
        diag_log text format ["[LC-TEST] %1 %2 %3", _name, _pass, _detail];
    };

    if (isNil "uksf_lifecycle_fnc_register") exitWith {
        ["register-refuses-a-third-name", false, "no uksf_lifecycle_fnc_register"] call _fnc_set;
        ["one-run-id", false, "no lifecycle run id"] call _fnc_set;
        ["old-entry-points-gone", false, "lifecycle request is absent"] call _fnc_set;
        if (!isNil "uksf_persistence_fnc_startShutdown") then {
            private _t = diag_tickTime;
            call uksf_persistence_fnc_startShutdown;
            ["silent-participant-misses-deadline", false, format ["startShutdown proceeded at %1", diag_tickTime - _t]] call _fnc_set;
        };
        [_checks] call uksf_dev_fnc_postResult;
    };

    private _refused = ["statistics"] call uksf_lifecycle_fnc_register;
    private _again = ["persistence"] call uksf_lifecycle_fnc_register;
    ["register-refuses-a-third-name", !_refused && {!_again} && {uksf_lifecycle_registered isEqualTo ["persistence", "telemetry"]}, str uksf_lifecycle_registered] call _fnc_set;
    ["no-phase-registry", isNil "uksf_lifecycle_fnc_registerPhase", "no registerPhase"] call _fnc_set;

    private _saved = uksf_lifecycle_runId;
    private _next = uksf_telemetry_nextProducer;
    uksf_lifecycle_runId = "";
    uksf_telemetry_sealStarted = false;
    call uksf_telemetry_fnc_admitBegin;
    private _skipped = uksf_telemetry_nextProducer isEqualTo _next;
    uksf_lifecycle_runId = _saved;
    uksf_telemetry_sealStarted = false;
    ["one-run-id", _saved isNotEqualTo "" && {uksf_telemetry_runId isEqualTo _saved} && {_skipped}, str [_saved, uksf_telemetry_runId, _skipped]] call _fnc_set;

    ["old-entry-points-gone", isNil "uksf_persistence_fnc_startShutdown" && {isNil "uksf_persistence_fnc_finishShutdown"}, "startShutdown and finishShutdown absent"] call _fnc_set;

    ["capture", _saved, "shutdown", 60, 0, []] call uksf_persistence_fnc_lifecyclePhase;
    private _skippedSave = uksf_lifecycle_saveSkipped && {!uksf_persistence_staged} && {!uksf_persistence_missionSaved};
    ["stop-during-load-publishes-nothing", _skippedSave, str [uksf_lifecycle_saveSkipped, uksf_persistence_staged, uksf_persistence_missionSaved]] call _fnc_set;

    uksf_lifecycle_deadlines = createHashMapFromArray [["admitStop", 1], ["freeze", 1], ["capture", 3], ["drain", 12], ["hold", 1], ["shutdown", 120]];
    uksf_lifecycle_silent = ["persistence"];
    private _started = diag_tickTime;
    ["shutdown"] call uksf_lifecycle_fnc_request;

    waitUntil {
        sleep 0.2;
        uksf_lifecycle_phase in ["drain", "shutdown"] || {diag_tickTime > _started + 12}
    };
    private _elapsed = diag_tickTime - _started;
    ["silent-participant-misses-deadline", uksf_lifecycle_phase in ["drain", "shutdown"] && {_elapsed >= 3} && {_elapsed < 10} && {!uksf_lifecycle_commandStarted}, str [_elapsed, uksf_lifecycle_phase, uksf_lifecycle_commandStarted]] call _fnc_set;

    waitUntil {
        sleep 0.1;
        uksf_lifecycle_phase isEqualTo "drain" || {diag_tickTime > _started + 12}
    };
    if (uksf_lifecycle_phase isEqualTo "drain") then {
        uksf_lifecycle_members = [["uidA", 2, "player"], ["uidB", 3, "player"], ["uidH", 4, "hc"]];
        ["ready", ["persistence", "uidA"]] call uksf_lifecycle_fnc_drain;
        ["ready", ["telemetry", "uidA"]] call uksf_lifecycle_fnc_drain;
        ["ready", ["persistence", "uidA"]] call uksf_lifecycle_fnc_drain;
        ["ready", ["telemetry", "uidH"]] call uksf_lifecycle_fnc_drain;
        ["ready", ["persistence", "uidB"]] call uksf_lifecycle_fnc_drain;
        private _kicked = uksf_lifecycle_kicked;
        ["kick-when-both-release", _kicked isEqualTo ["uidA"], str _kicked] call _fnc_set;

        uksf_telemetry_drainPending = [9];
        uksf_telemetry_drainSealed = [];
        uksf_telemetry_drainFailed = false;
        uksf_telemetry_readySent = [];
        uksf_telemetry_admitState = createHashMapFromArray [[9, [2, false, "", false, false, false, -1, false, diag_tickTime]]];
        [9, "sealed", "{""status"":""committed"",""sha256"":""abc""}", 0] call uksf_telemetry_fnc_lifecycleSeal;
        private _names = uksf_lifecycle_ready getOrDefault ["uidA", []];
        ["seal-receipt-playerReady", "telemetry" in _names, str _names] call _fnc_set;

        uksf_telemetry_drainPending = [8];
        uksf_telemetry_drainSealed = [];
        uksf_telemetry_drainFailed = false;
        uksf_telemetry_admitState = createHashMapFromArray [[8, [3, false, "", false, false, false, -1, false, diag_tickTime]]];
        [8, "sealed", "", 0] call uksf_telemetry_fnc_lifecycleSeal;
        ["seal-empty-scan-failed", uksf_telemetry_drainFailed, str uksf_telemetry_drainFailed] call _fnc_set;
    } else {
        ["kick-when-both-release", false, uksf_lifecycle_phase] call _fnc_set;
    };

    waitUntil {
        sleep 0.2;
        uksf_lifecycle_phase isEqualTo "shutdown" || {diag_tickTime > _started + 20}
    };
    if (uksf_lifecycle_phase isEqualTo "shutdown") then {
        ["report", ["persistence", "shutdown", "failed", "unconfirmed"]] call uksf_lifecycle_fnc_phase;
        ["bare-2xx-is-failed", uksf_lifecycle_saveOutcome isEqualTo "unconfirmed" && {!uksf_persistence_missionSaved} && {!uksf_lifecycle_commandStarted}, str [uksf_lifecycle_saveOutcome, uksf_persistence_missionSaved, uksf_lifecycle_commandStarted]] call _fnc_set;
    } else {
        ["bare-2xx-is-failed", false, uksf_lifecycle_phase] call _fnc_set;
    };

    uksf_lifecycle_commandStarted = true;
    [_checks] call uksf_dev_fnc_postResult;
};
