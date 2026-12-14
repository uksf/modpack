if (!isServer) exitWith {};

[] spawn {
    waitUntil {sleep 0.1; missionNamespace getVariable ["uksf_persistence_loaded", false]};
    private _originalScheduler = CBA_fnc_addPerFrameHandler;
    CBA_fnc_addPerFrameHandler = {
        uksf_review_scheduled = _this;
        1
    };
    uksf_persistence_saveObjectQueue = [];
    uksf_lifecycle_phaseDeadlineAt = nil;
    [[], {}, []] call uksf_persistence_fnc_shutdownSavePfh;
    private _arguments = uksf_review_scheduled#2;
    ["reviewFallback", str (abs ((_arguments#3) - (_arguments#2) - 60) < 0.01)] call lc_fnc_log;
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 30;
    private _deadline = uksf_lifecycle_phaseDeadlineAt;
    [[], {}, []] call uksf_persistence_fnc_shutdownSavePfh;
    _arguments = uksf_review_scheduled#2;
    ["reviewDeadline", str (abs ((_arguments#3) - _deadline + 5) < 0.01)] call lc_fnc_log;
    CBA_fnc_addPerFrameHandler = _originalScheduler;

    private _originalShutdownSave = uksf_persistence_fnc_shutdownSave;
    private _originalPayload = uksf_persistence_fnc_sessionPayload;
    private _originalDelivered = uksf_persistence_fnc_lifecycleDelivered;
    uksf_persistence_fnc_shutdownSave = {
        params ["_callback"];
        uksf_review_partialAtCallback = uksf_persistence_stagedPartial;
        [0, [], true] call _callback;
    };
    uksf_persistence_fnc_sessionPayload = {
        if (uksf_review_mode isEqualTo "deadline") then {
            uksf_lifecycle_phaseDeadlineAt = diag_tickTime - 1;
        } else {
            uksf_lifecycle_phase = "drain";
        };
        createHashMap
    };
    uksf_persistence_fnc_lifecycleDelivered = {uksf_review_report = _this};
    {
        uksf_review_mode = _x;
        uksf_lifecycle_phase = "capture";
        uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 30;
        uksf_lifecycle_saveSkipped = false;
        uksf_persistence_stagedPartial = true;
        uksf_review_report = [];
        ["capture", "review", "shutdown", 30, 0, []] call uksf_persistence_fnc_lifecyclePhase;
        private _clean = !uksf_persistence_staged && {isNil "uksf_persistence_stagedPayload"} && {isNil "uksf_persistence_stagedProfile"} && {!uksf_persistence_stagedPartial};
        [format ["reviewCapture_%1", _x], str (_clean && {uksf_lifecycle_saveSkipped} && {uksf_review_report isEqualTo ["capture", "failed", ""]})] call lc_fnc_log;
        [format ["reviewReset_%1", _x], str (!uksf_review_partialAtCallback)] call lc_fnc_log;
    } forEach ["deadline", "phase"];
    uksf_persistence_fnc_shutdownSave = _originalShutdownSave;
    uksf_persistence_fnc_sessionPayload = _originalPayload;
    uksf_persistence_fnc_lifecycleDelivered = _originalDelivered;

    private _originalSaveData = uksf_persistence_fnc_saveData;
    private _originalWait = uksf_persistence_fnc_waitForDelivery;
    uksf_persistence_fnc_saveData = {uksf_review_submittedPartial = _this#0; 0};
    uksf_persistence_fnc_waitForDelivery = {};
    uksf_persistence_staged = true;
    uksf_persistence_stagedPartial = nil;
    uksf_review_submittedPartial = nil;
    uksf_lifecycle_phase = "shutdown";
    uksf_lifecycle_phaseDeadlineAt = diag_tickTime + 30;
    ["shutdown", "review", "shutdown", 30, 0, []] call uksf_persistence_fnc_lifecyclePhase;
    ["reviewMissingPartial", str (missionNamespace getVariable ["uksf_review_submittedPartial", true] isEqualTo false)] call lc_fnc_log;
    uksf_persistence_fnc_saveData = _originalSaveData;
    uksf_persistence_fnc_waitForDelivery = _originalWait;
    uksf_persistence_staged = false;
    uksf_persistence_stagedPayload = nil;
    uksf_persistence_stagedProfile = nil;
    uksf_persistence_stagedPartial = false;
    uksf_lifecycle_phase = nil;
    uksf_lifecycle_phaseDeadlineAt = nil;
    uksf_lifecycle_saveSkipped = false;
    ["reviewDone"] call lc_fnc_log;
};
