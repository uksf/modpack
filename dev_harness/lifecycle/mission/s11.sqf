/*
    Author:
        Tim Beswick

    Description:
        Proves the four lifecycle High fixes against the running server.
        Functions are compileFinal, so this observes variables and events.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] execVM "s11.sqf"
*/
if (!isServer) exitWith {};

[] spawn {
    private _checks = createHashMap;
    private _fnc_set = {
        params ["_name", "_pass", "_detail"];
        _checks set [_name, [_pass, _detail]];
        diag_log text format ["[LC-TEST] %1 %2 %3", _name, _pass, _detail];
    };
    private _fnc_until = {
        params ["_seconds"];
        private _until = diag_tickTime + _seconds;
        waitUntil { diag_tickTime >= _until };
    };

    waitUntil {
        sleep 0.5;
        !isNil "uksf_persistence_dataNamespace" && {!isNil "uksf_persistence_fnc_gatePlay"} || {diag_tickTime > 90}
    };
    if (isNil "uksf_persistence_fnc_gatePlay") exitWith {
        ["probe-ready", false, "gate missing"] call _fnc_set;
    };
    ["probe-ready", true, ""] call _fnc_set;

    private _group = createGroup west;
    private _unit = _group createUnit ["B_Soldier_F", [0, 0, 0], [], 0, "NONE"];
    uksf_lifecycle_admitting = false;
    uksf_lifecycle_locked = false;
    uksf_lifecycle_phase = "";
    uksf_lifecycle_members = [["uidFrozen", 2, "player"]];
    [_unit, objNull] call uksf_persistence_fnc_gatePlay;
    private _refused = [uksf_persistence_hashFirstRespawn, ""] call CBA_fnc_hashGet;
    ["h1-refused-during-load", _refused, str _refused] call _fnc_set;
    [] call uksf_lifecycle_fnc_loaded;
    private _opened = diag_tickTime + 3;
    waitUntil { diag_tickTime >= _opened || {([uksf_persistence_hashFirstRespawn, ""] call CBA_fnc_hashGet) isEqualTo false} };
    ["h1-opens-on-loaded", ([uksf_persistence_hashFirstRespawn, ""] call CBA_fnc_hashGet) isEqualTo false, "loaded"] call _fnc_set;
    [uksf_persistence_hashFirstRespawn, "", true] call CBA_fnc_hashSet;
    uksf_lifecycle_phase = "drain";
    uksf_lifecycle_admitting = false;
    uksf_lifecycle_locked = true;
    [_unit, objNull] call uksf_persistence_fnc_gatePlay;
    [1] call _fnc_until;
    ["h1-refused-after-lock", [uksf_persistence_hashFirstRespawn, ""] call CBA_fnc_hashGet, "locked"] call _fnc_set;
    ["h1-roster-unchanged", uksf_lifecycle_members isEqualTo [["uidFrozen", 2, "player"]], str uksf_lifecycle_members] call _fnc_set;

    lc_telemetryReports = [];
    ["uksf_lifecycle_report", {
        params ["_name", "_phase", "_result"];
        if (_name isEqualTo "telemetry" && {_phase isEqualTo "drain"}) then {
            lc_telemetryReports pushBack _result;
        };
    }] call CBA_fnc_addEventHandler;
    lc_skips = 0;
    ["uksf_lifecycle_saveSkipped", { lc_skips = lc_skips + 1 }] call CBA_fnc_addEventHandler;

    uksf_lifecycle_phase = "drain";
    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_registered = ["persistence", "telemetry"];
    uksf_lifecycle_kicked = [];
    uksf_lifecycle_ready = createHashMap;
    uksf_lifecycle_gone = [];
    uksf_lifecycle_commandStarted = true;
    uksf_telemetry_sealStarted = true;
    uksf_telemetry_admitted = createHashMapFromArray [[2, [9, diag_tickTime]]];
    uksf_telemetry_admitState = createHashMap;
    uksf_lifecycle_runId = "run-s11";
    private _fnc_receipt = {
        params ["_producer", "_seg"];
        createHashMapFromArray [
            ["status", "committed"],
            ["sha256", "abc"],
            ["run", uksf_lifecycle_runId],
            ["producer", str _producer],
            ["segNo", _seg]
        ]
    };
    private _receipt = [9, 1] call _fnc_receipt;
    uksf_lifecycle_members = [["uidA", 2, "player"]];
    ["drain", uksf_lifecycle_runId, "shutdown", 45, 30, uksf_lifecycle_members] call uksf_telemetry_fnc_lifecyclePhase;
    ["ready", ["persistence", "uidA"]] call uksf_lifecycle_fnc_drain;
    [3] call _fnc_until;
    [9, "sealed", _receipt, 0, "abc", 1] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-receipt-kicks-before-hold", uksf_lifecycle_kicked isEqualTo ["uidA"], str uksf_lifecycle_kicked] call _fnc_set;

    lc_telemetryReports = [];
    uksf_lifecycle_gone = ["uidA"];
    uksf_telemetry_admitted = createHashMapFromArray [[4, [11, diag_tickTime]]];
    uksf_lifecycle_members = [["uidA", 2, "player"], ["uidH", 4, "hc"]];
    private _drainStart = diag_tickTime;
    ["drain", uksf_lifecycle_runId, "shutdown", 45, 30, uksf_lifecycle_members] call uksf_telemetry_fnc_lifecyclePhase;
    ["gone", ["uidA"]] call uksf_lifecycle_fnc_drain;
    waitUntil { diag_tickTime >= _drainStart + 15 };
    [11, "sealed", [11, 1] call _fnc_receipt, 0, "abc", 1] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-no-completion-before-dedi", lc_telemetryReports isEqualTo [], str lc_telemetryReports] call _fnc_set;
    waitUntil { diag_tickTime >= _drainStart + 20 };
    [1, "sealed", [1, 1] call _fnc_receipt, 0, "abc", 1] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-completion-after-dedi", lc_telemetryReports isEqualTo ["done"], str lc_telemetryReports] call _fnc_set;
    ["h2-no-hc-kick", uksf_lifecycle_kicked find "uidH" < 0, str uksf_lifecycle_kicked] call _fnc_set;

    lc_telemetryReports = [];
    uksf_telemetry_admitState = createHashMapFromArray [[7, [5, false, "", false, false, false, -1, false, diag_tickTime]]];
    uksf_telemetry_admitted = createHashMapFromArray [[5, [7, diag_tickTime]]];
    uksf_lifecycle_members = [["uidH", 4, "hc"]];
    ["drain", uksf_lifecycle_runId, "shutdown", 45, 30, uksf_lifecycle_members] call uksf_telemetry_fnc_lifecyclePhase;
    uksf_telemetry_admitted set [8, [12, diag_tickTime]];
    [12, "sealed", "", 0] call uksf_telemetry_fnc_lifecycleSeal;
    [1, "sealed", [1, 1] call _fnc_receipt, 0, "abc", 1] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-pending-and-late-not-required", lc_telemetryReports isEqualTo ["done"], str lc_telemetryReports] call _fnc_set;

    lc_telemetryReports = [];
    uksf_lifecycle_kicked = [];
    uksf_lifecycle_ready = createHashMap;
    uksf_telemetry_admitState = createHashMap;
    uksf_telemetry_admitted = createHashMapFromArray [[2, [9, diag_tickTime]]];
    uksf_lifecycle_members = [["uidA", 2, "player"]];
    ["drain", uksf_lifecycle_runId, "shutdown", 45, 30, uksf_lifecycle_members] call uksf_telemetry_fnc_lifecyclePhase;
    private _failAt = diag_tickTime;
    [9, "error", "", 0] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-seal-fail-releases", "telemetry" in (uksf_lifecycle_ready getOrDefault ["uidA", []]) && {diag_tickTime - _failAt < 1}, str (uksf_lifecycle_ready getOrDefault ["uidA", []])] call _fnc_set;
    [1, "sealed", "", 0] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-empty-scan-failed", lc_telemetryReports isEqualTo ["failed"], str lc_telemetryReports] call _fnc_set;

    uksf_lifecycle_phase = "capture";
    uksf_lifecycle_goal = "shutdown";
    uksf_persistence_loaded = true;
    uksf_persistence_dataSaved = true;
    uksf_persistence_omitCallback = false;
    uksf_persistence_playerUids = [];
    uksf_persistence_abortedObjectIds = ["box1"];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", [["box1", "Box_NATO_Ammo_F", [1, 2, 3]]]];
    private _publishes = missionNamespace getVariable ["uksf_persistence_publishCount", 0];
    ["capture", uksf_lifecycle_runId, "shutdown", 30, 0, []] call uksf_persistence_fnc_lifecyclePhase;
    private _stagedUntil = diag_tickTime + 5;
    waitUntil { diag_tickTime >= _stagedUntil || {!isNil "uksf_persistence_stagedPayload"} };
    ["box1"] call uksf_persistence_fnc_removeAbortedObject;
    ["h3-no-publish-during-drain", (missionNamespace getVariable ["uksf_persistence_publishCount", 0]) isEqualTo _publishes, str (missionNamespace getVariable ["uksf_persistence_publishCount", 0])] call _fnc_set;
    uksf_persistence_terminalSubmit = true;
    private _seq = [false] call uksf_persistence_fnc_saveData;
    uksf_persistence_terminalSubmit = false;
    private _fresh = [false] call uksf_persistence_fnc_sessionPayload;
    ["h3-staged-bytes", uksf_persistence_submittedPayload isEqualTo uksf_persistence_stagedPayload && {uksf_persistence_submittedPayload isNotEqualTo _fresh}, str [_seq, _publishes]] call _fnc_set;

    uksf_lifecycle_captureClosed = false;
    uksf_lifecycle_goal = "";
    uksf_lifecycle_phase = "";
    uksf_lifecycle_endingSent = false;
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 50;
    uksf_lifecycle_silent = ["telemetry"];
    uksf_lifecycle_deadlines = createHashMapFromArray [["admitStop", 0.3], ["freeze", 0.3], ["capture", 20], ["drain", 0.3], ["hold", 0], ["shutdown", 4]];
    private _captures = missionNamespace getVariable ["uksf_persistence_captureStarts", 0];
    ["restart"] call uksf_lifecycle_fnc_request;
    private _capUntil = diag_tickTime + 4;
    waitUntil { diag_tickTime >= _capUntil || {uksf_lifecycle_phase isEqualTo "capture"} };
    ["shutdown"] call uksf_lifecycle_fnc_request;
    ["shutdown"] call uksf_lifecycle_fnc_request;
    [1] call _fnc_until;
    ["h3-one-capture", (missionNamespace getVariable ["uksf_persistence_captureStarts", 0]) isEqualTo (_captures + 1) && {uksf_lifecycle_goal isEqualTo "shutdown"}, str (missionNamespace getVariable ["uksf_persistence_captureStarts", 0])] call _fnc_set;

    uksf_lifecycle_kicked = [];
    uksf_lifecycle_gone = [];
    uksf_lifecycle_ready = createHashMap;
    uksf_lifecycle_members = [["uidA", 2, "player"]];
    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_silent = ["persistence", "telemetry"];
    uksf_lifecycle_deadlines = createHashMapFromArray [["drain", 45], ["hold", 30]];
    setAccTime 10;
    uksf_lifecycle_phase = "drain";
    ["ready", ["persistence", "uidA"]] call uksf_lifecycle_fnc_drain;
    ["begin", 30] call uksf_lifecycle_fnc_drain;
    private _fastUntil = diag_tickTime + 5;
    waitUntil { diag_tickTime >= _fastUntil };
    ["h4-fast-time-no-early-release", uksf_lifecycle_kicked isEqualTo [], str uksf_lifecycle_kicked] call _fnc_set;
    setAccTime 0.1;
    uksf_lifecycle_kicked = [];
    uksf_lifecycle_ready = createHashMap;
    uksf_lifecycle_phase = "";
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 50;
    ["drain"] call uksf_lifecycle_fnc_phase;
    ["ready", ["persistence", "uidA"]] call uksf_lifecycle_fnc_drain;
    private _slowStart = diag_tickTime;
    waitUntil { diag_tickTime >= _slowStart + 32 };
    ["h4-slow-time-release-at-30", "uidA" in uksf_lifecycle_kicked, str [uksf_lifecycle_kicked, diag_tickTime - _slowStart]] call _fnc_set;
    waitUntil { diag_tickTime >= _slowStart + 47 };
    ["h4-slow-time-drain-expires-at-45", uksf_lifecycle_phase isNotEqualTo "drain", str [uksf_lifecycle_phase, diag_tickTime - _slowStart]] call _fnc_set;
    setAccTime 1;

    uksf_lifecycle_phase = "";
    uksf_lifecycle_goal = "";
    uksf_lifecycle_captureClosed = false;
    uksf_lifecycle_saveSkipped = false;
    uksf_lifecycle_savingSent = false;
    uksf_lifecycle_endingSent = false;
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 50;
    uksf_lifecycle_reports = createHashMap;
    uksf_lifecycle_silent = [];
    uksf_persistence_omitCallback = true;
    uksf_persistence_captureResolved = false;
    private _skips = lc_skips;
    private _beforeSkip = missionNamespace getVariable ["uksf_persistence_publishCount", 0];
    uksf_lifecycle_deadlines = createHashMapFromArray [["admitStop", 0.3], ["freeze", 0.3], ["capture", 1], ["drain", 0.3], ["hold", 0], ["shutdown", 4]];
    ["shutdown"] call uksf_lifecycle_fnc_request;
    private _skipUntil = diag_tickTime + 6;
    waitUntil { diag_tickTime >= _skipUntil || {uksf_lifecycle_saveSkipped} };
    ["h4-missing-callback-skipped", lc_skips isEqualTo (_skips + 1) && {uksf_lifecycle_savingSent isEqualTo false} && {(missionNamespace getVariable ["uksf_persistence_publishCount", 0]) isEqualTo _beforeSkip}, str [lc_skips, uksf_lifecycle_savingSent, missionNamespace getVariable ["uksf_persistence_publishCount", 0]]] call _fnc_set;
    uksf_persistence_omitCallback = false;

    uksf_lifecycle_phase = "";
    uksf_lifecycle_goal = "";
    uksf_lifecycle_captureClosed = false;
    uksf_lifecycle_saveSkipped = false;
    uksf_lifecycle_saveOutcome = "";
    uksf_lifecycle_endingSent = false;
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 50;
    uksf_lifecycle_commandStarted = false;
    uksf_lifecycle_reports = createHashMap;
    uksf_persistence_missionSaved = false;
    uksf_lifecycle_silent = ["persistence", "telemetry"];
    uksf_lifecycle_deadlines = createHashMapFromArray [["admitStop", 0.3], ["freeze", 0.3], ["capture", 0.3], ["drain", 0.3], ["hold", 0], ["shutdown", 2]];
    private _budgetStart = diag_tickTime;
    diag_log text format ["[LC-TEST] budget-start %1", _budgetStart];
    ["shutdown"] call uksf_lifecycle_fnc_request;
    private _budgetUntil = _budgetStart + 8;
    waitUntil { diag_tickTime >= _budgetUntil || {!isNil "uksf_lifecycle_shutdownAt"} };
    private _issued = missionNamespace getVariable ["uksf_lifecycle_shutdownAt", -1];
    ["h4-timeout-within-budget", uksf_lifecycle_saveOutcome isEqualTo "timeout" && {uksf_persistence_missionSaved isEqualTo false} && {_issued > 0} && {_issued - _budgetStart <= 4}, str [uksf_lifecycle_saveOutcome, _issued - _budgetStart]] call _fnc_set;
    diag_log text "[LC-TEST] DONE";
};
