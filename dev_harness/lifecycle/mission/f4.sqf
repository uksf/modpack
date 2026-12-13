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

    waitUntil { !isNil "uksf_persistence_dataNamespace" };
    uksf_persistence_loaded = true;
    uksf_persistence_dataSaved = true;
    uksf_persistence_omitCallback = false;
    uksf_persistence_captureResolved = false;
    uksf_persistence_staged = false;
    uksf_persistence_stagedPayload = nil;
    uksf_persistence_playerUids = ["keptuid0000000001"];
    uksf_persistence_serializers = [];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", []];
    uksf_persistence_dataNamespace setVariable ["keptuid0000000001", [[1, 2, 3], ["", "", -1], 0, "", [], 0, "", false, [], [], [false]]];

    private _empty = [false, []] call uksf_persistence_fnc_sessionPayload;
    private _emptyPlayers = (_empty getOrDefault ["data", createHashMap]) getOrDefault ["players", createHashMap];
    ["h4-empty-roster", count _emptyPlayers == 0, str keys _emptyPlayers] call _fnc_set;

    uksf_lifecycle_phase = "capture";
    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 30;
    uksf_lifecycle_saveSkipped = false;
    uksf_lifecycle_silent = [];
    ["capture", "run-f4", "shutdown", 30, 0, []] call uksf_persistence_fnc_lifecyclePhase;
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime - 1;
    private _captureUntil = diag_tickTime + 4;
    waitUntil { diag_tickTime >= _captureUntil || {uksf_persistence_captureResolved} };
    [1] call _fnc_until;
    ["h4-capture-not-staged", uksf_persistence_staged isEqualTo false, str uksf_persistence_staged] call _fnc_set;
    ["h4-capture-one-skip", uksf_lifecycle_saveSkipped isEqualTo true, str uksf_lifecycle_saveSkipped] call _fnc_set;

    uksf_lifecycle_silent = ["persistence"];
    uksf_lifecycle_phase = "capture";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime - 1;
    uksf_lifecycle_reports = createHashMap;
    uksf_lifecycle_saveSkipped = false;
    uksf_persistence_staged = false;
    ["report", ["persistence", "capture", "done", ""]] call uksf_lifecycle_fnc_phase;
    private _late = uksf_lifecycle_reports getOrDefault ["capture", createHashMap];
    ["h4-silent-done-rejected", !("persistence" in keys _late) || {(_late get "persistence")#0 isNotEqualTo "done"}, str _late] call _fnc_set;

    uksf_lifecycle_silent = [];
    uksf_lifecycle_phase = "shutdown";
    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 30;
    uksf_lifecycle_saveSkipped = false;
    uksf_persistence_loaded = true;
    uksf_persistence_staged = true;
    uksf_persistence_stagedPayload = createHashMapFromArray [["key", "f4"], ["data", createHashMap]];
    uksf_persistence_missionSaved = false;
    ["shutdown", "run-f4", "shutdown", 30, 0, []] call uksf_persistence_fnc_lifecyclePhase;
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime - 1;
    private _deliveryUntil = diag_tickTime + 3;
    waitUntil { diag_tickTime >= _deliveryUntil || {uksf_persistence_missionSaved} };
    [1] call _fnc_until;
    ["h4-delivery-rejected", uksf_persistence_missionSaved isEqualTo false, str uksf_persistence_missionSaved] call _fnc_set;

    uksf_f4_waitResults = createHashMap;
    {
        _x params ["_event", "_budget"];
        private _key = format ["%1-%2", _event, _budget];
        private _sequence = [_event, createHashMapFromArray [["probe", "f4-cutoff-pending"]]] call uksf_api_fnc_sendEvent;
        private _deadline = diag_tickTime + _budget;
        [_sequence, _budget, {
            params ["_outcome", "_arguments"];
            _arguments params ["_key"];
            private _results = uksf_f4_waitResults getOrDefault [_key, []];
            _results pushBack [_outcome, diag_tickTime];
            uksf_f4_waitResults set [_key, _results];
        }, [_key], _deadline] call uksf_api_fnc_whenSent;
        [_budget + 0.8] call _fnc_until;
        private _results = uksf_f4_waitResults getOrDefault [_key, []];
        private _pass = _sequence > 0 && {count _results == 1} && {(_results#0)#0 isEqualTo "timeout"} && {((_results#0)#1) <= _deadline + 0.15};
        [format ["h4-cutoff-%1", _key], _pass, str [_sequence, _deadline, _results]] call _fnc_set;
    } forEach [["mission_ended", 0], ["mission_ended", 0.6], ["shutdown_stopping", 0], ["shutdown_stopping", 0.6]];

    uksf_lifecycle_goal = "end";
    uksf_lifecycle_phase = "shutdown";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 0.2;
    uksf_lifecycle_commandStarted = false;
    uksf_lifecycle_ended = false;
    uksf_lifecycle_locked = false;
    ["finish"] call uksf_lifecycle_fnc_command;
    ["h4-end-nowait", uksf_lifecycle_locked, str uksf_lifecycle_locked] call _fnc_set;

    uksf_lifecycle_goal = "shutdown";
    uksf_lifecycle_phase = "shutdown";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 0.2;
    uksf_lifecycle_commandStarted = false;
    uksf_lifecycle_saveSkipped = false;
    uksf_lifecycle_ended = false;
    uksf_lifecycle_locked = false;
    uksf_lifecycle_saveOutcome = "";
    uksf_persistence_staged = true;

    { _checks set [_x, [false, "missing"]] } forEach ([
        "h4-empty-roster", "h4-capture-not-staged", "h4-capture-one-skip", "h4-silent-done-rejected", "h4-delivery-rejected", "h4-end-nowait"
    ] select {!(_x in keys _checks)});
    private _failed = keys _checks select {!((_checks get _x)#0)};
    diag_log text format ["[LC-TEST] DONE %1 %2", count _failed, _failed joinString ","];
    diag_log text format ["[LC-TEST] h4-command-start %1 %2", diag_tickTime, uksf_lifecycle_phaseDeadlineAt];
    ["finish"] call uksf_lifecycle_fnc_command;
};
