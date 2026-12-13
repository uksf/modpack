/*
    Author:
        Tim Beswick

    Description:
        Drives capture, the phase cutoff and the seal result through the
        running server. A string receipt is not a success. The shutdown
        request is last because it ends the mission.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] execVM "f3.sqf"
*/
if (!isServer) exitWith {};

[] spawn {
    private _checks = createHashMap;
    private _fnc_set = {
        params ["_name", "_pass", "_detail"];
        _checks set [_name, [_pass, _detail]];
        diag_log text format ["[LC-TEST] %1 %2 %3", _name, _pass, _detail];
    };

    waitUntil {
        sleep 0.5;
        !isNil "uksf_persistence_dataNamespace" && {!isNil "uksf_lifecycle_fnc_phase"} || {diag_tickTime > 90}
    };
    if (isNil "uksf_lifecycle_fnc_phase") exitWith {
        ["probe-ready", false, "phase missing"] call _fnc_set;
        diag_log text "[LC-TEST] DONE";
    };
    ["probe-ready", true, ""] call _fnc_set;

    uksf_persistence_loaded = true;
    uksf_persistence_dataSaved = true;
    uksf_persistence_omitCallback = false;
    uksf_persistence_captureResolved = false;
    uksf_persistence_staged = false;
    uksf_persistence_stagedPayload = nil;
    uksf_persistence_playerUids = ["frozenuid00000001", "lateuid0000000001"];
    uksf_persistence_serializers = [["lc_wire", { [9, 8, 7] }]];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", [[
        "box1", "Box_NATO_Ammo_F", [1, 2, 3], [[0, 1, 0], [0, 0, 1]], 0, 1,
        ["arifle"], ["30Rnd"], ["pylon"], ["logi"], ["attached"], ["rack"], ["cargo"], ["inv"],
        [false, "blufor"], "pulse", ["repair"], "named"
    ]]];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_dateTime", [2026, 12, 13, 1, 2, 3]];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_deletedObjects", ["gone"]];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_mapMarkers", [["marker", 1]]];
    uksf_persistence_dataNamespace setVariable ["frozenuid00000001", [[4, 5, 6], ["veh", "cargo", 0], 90, "amov", ["uniform"], 0, "stable", false, ["item"], ["radio"], [false]]];
    uksf_persistence_dataNamespace setVariable ["lateuid0000000001", [[7, 8, 9], ["", "", -1], 0, "", [], 0, "late", false, [], [], [false]]];
    uksf_persistence_dataNamespace setVariable ["lc_wire", [9, 8, 7]];
    uksf_lifecycle_phase = "capture";
    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_runId = "run-f3";
    ["capture", "run-f3", "shutdown", 30, 0, [["frozenuid00000001", 2, "player"]]] call uksf_persistence_fnc_lifecyclePhase;
    private _stagedUntil = diag_tickTime + 8;
    waitUntil { diag_tickTime >= _stagedUntil || {!isNil "uksf_persistence_stagedPayload"} };
    private _payload = missionNamespace getVariable ["uksf_persistence_stagedPayload", createHashMap];
    private _data = _payload getOrDefault ["data", createHashMap];
    private _players = _data getOrDefault ["players", createHashMap];
    private _object = (_data getOrDefault ["objects", []]) param [0, createHashMap];
    private _player = _players getOrDefault ["frozenuid00000001", createHashMap];
    ["h3-frozen-not-late", (keys _players) isEqualTo ["frozenuid00000001"], str keys _players] call _fnc_set;
    ["h3-position-unwrapped", (_object getOrDefault ["position", []]) isEqualTo [1, 2, 3], str (_object getOrDefault ["position", []])] call _fnc_set;
    ["h3-vector-unwrapped", (_object getOrDefault ["vectorDirUp", []]) isEqualTo [[0, 1, 0], [0, 0, 1]], str (_object getOrDefault ["vectorDirUp", []])] call _fnc_set;
    ["h3-medical-string", (_object getOrDefault ["aceMedical", ""]) isEqualTo "pulse", str (_object getOrDefault ["aceMedical", ""])] call _fnc_set;
    ["h3-player-position", (_player getOrDefault ["position", []]) isEqualTo [4, 5, 6], str (_player getOrDefault ["position", []])] call _fnc_set;
    ["h3-player-medical", (_player getOrDefault ["aceMedical", ""]) isEqualTo "stable", str (_player getOrDefault ["aceMedical", ""])] call _fnc_set;
    private _dateTime = _data getOrDefault ["dateTime", []];
    ["h3-datetime-unwrapped", _dateTime isEqualType [] && {count _dateTime > 0} && {(_dateTime#0) isEqualType 0}, str _dateTime] call _fnc_set;
    ["h3-serializer-unwrapped", (_data getOrDefault ["lc_wire", []]) isEqualTo [9, 8, 7], str (_data getOrDefault ["lc_wire", []])] call _fnc_set;
    uksf_persistence_submittedPayload = uksf_persistence_stagedPayload;
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", [["box1", "Box_NATO_Ammo_F", [9, 9, 9]]]];
    uksf_persistence_terminalSubmit = true;
    private _seq = [false] call uksf_persistence_fnc_saveData;
    uksf_persistence_terminalSubmit = false;
    private _wire = missionNamespace getVariable ["uksf_api_wireBody", ""];
    private _profile = [profileNamespace getVariable [uksf_persistence_key, []]] call CBA_fnc_deserializeNamespace;
    private _profilePosition = ((_profile getVariable ["uksf_persistence_objects", []]) param [0, []]) param [2, []];
    private _plain = _wire find "[1.000000,2.000000,3.000000]";
    private _wrapped = _wire find "[[1.000000,2.000000,3.000000]]";
    private _pulse = _wire find """pulse""";
    ["h3-wire-matches-staged", _wire isNotEqualTo "" && {_wrapped < 0} && {_plain >= 0} && {_pulse >= 0} && {uksf_persistence_submittedPayload isEqualTo uksf_persistence_stagedPayload}, str [_seq, _plain, _wrapped, _pulse]] call _fnc_set;
    ["h3-profile-from-staged", _profilePosition isEqualTo [1, 2, 3], str _profilePosition] call _fnc_set;

    uksf_lifecycle_phase = "drain";
    uksf_lifecycle_goal = "shutdown";
    uksf_telemetry_drainReported = false;
    uksf_telemetry_drainRoster = [[9, "uidA", "player", 2]];
    uksf_telemetry_drainReceipts = [];
    uksf_telemetry_drainFailedIds = [];
    uksf_telemetry_drainFailed = false;
    uksf_telemetry_readySent = [];
    uksf_lifecycle_runId = "run-f3";
    [9, "sealed", "{""status"":""committed"",""sha256"":""abc""}", 0] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-partial-receipt-failed", 9 in uksf_telemetry_drainFailedIds && {uksf_telemetry_drainReceipts isEqualTo []}, str [uksf_telemetry_drainReceipts, uksf_telemetry_drainFailedIds]] call _fnc_set;
    uksf_telemetry_drainReceipts = [];
    uksf_telemetry_drainFailedIds = [];
    uksf_telemetry_drainFailed = false;
    uksf_telemetry_drainReported = false;
    [9, "sealed", "", 0] call uksf_telemetry_fnc_lifecycleSeal;
    ["h2-empty-scan-failed", 9 in uksf_telemetry_drainFailedIds, str uksf_telemetry_drainFailedIds] call _fnc_set;

    private _started = diag_tickTime;
    missionNamespace setVariable ["lc_whenSentAt", -1];
    [99999, 0, {
        missionNamespace setVariable ["lc_whenSentAt", diag_tickTime];
    }, []] call uksf_api_fnc_whenSent;
    private _whenAt = missionNamespace getVariable ["lc_whenSentAt", -1];
    ["h4-zero-left-no-wait", _whenAt > 0 && {_whenAt - _started < 0.15}, str (_whenAt - _started)] call _fnc_set;

    uksf_lifecycle_phase = "";
    uksf_lifecycle_goal = "";
    uksf_lifecycle_captureClosed = false;
    uksf_lifecycle_saveSkipped = false;
    uksf_lifecycle_savingSent = false;
    uksf_lifecycle_endingSent = false;
    uksf_lifecycle_commandStarted = false;
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 50;
    uksf_lifecycle_reports = createHashMap;
    uksf_lifecycle_silent = ["persistence", "telemetry"];
    uksf_lifecycle_deadlines = createHashMapFromArray [["admitStop", 0.3], ["freeze", 0.3], ["capture", 0.6], ["drain", 0.3], ["hold", 0], ["shutdown", 0]];
    ["uksf_lifecycle_phase", {
        params ["_phase"];
        if (_phase isNotEqualTo "shutdown") exitWith {};
        [{
            diag_log text format ["[LC-TEST] h4-at-shutdown %1 %2 %3", uksf_lifecycle_saveSkipped, uksf_lifecycle_savingSent, uksf_lifecycle_saveOutcome];
        }, [], 0] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_addEventHandler;
    ["shutdown"] call uksf_lifecycle_fnc_request;
    private _skipUntil = diag_tickTime + 6;
    waitUntil { diag_tickTime >= _skipUntil || {uksf_lifecycle_phase isEqualTo "shutdown"} };
    ["h4-silent-skipped", uksf_lifecycle_saveSkipped && {uksf_lifecycle_savingSent isEqualTo false}, str [uksf_lifecycle_saveSkipped, uksf_lifecycle_savingSent, uksf_lifecycle_saveOutcome]] call _fnc_set;
    ["report", ["persistence", "capture", "done", "delivered"]] call uksf_lifecycle_fnc_phase;
    ["h4-late-result-ignored", uksf_lifecycle_savingSent isEqualTo false && {uksf_lifecycle_saveOutcome isNotEqualTo "delivered"}, str [uksf_lifecycle_savingSent, uksf_lifecycle_saveOutcome]] call _fnc_set;
    diag_log text "[LC-TEST] DONE";
};
