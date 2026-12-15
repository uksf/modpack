if (hasInterface) exitWith {};
if !(missionNamespace getVariable ["lc_openCapture", true]) then {uksf_lifecycle_runId = ""};
lc_openMaximumFrame = 0;
lc_openFrames = 0;
lc_openStarted = false;
lc_openFinished = false;
lc_openReported = false;
lc_openTrace = [];
lc_openProbe = addMissionEventHandler ["EachFrame", {
    private _raw = "uksf" callExtension "telemetryStatus";
    private _status = if ((_raw select [0, 1]) isEqualTo "[") then {parseSimpleArray _raw} else {[]};
    private _state = _status param [0, "none"];
    if (_state isEqualTo "starting") then {lc_openStarted = true};
    private _active = missionNamespace getVariable ["uksf_telemetry_captureActive", false];
    if (count lc_openTrace < 30) then {
        lc_openTrace pushBack [diag_frameNo, round (diag_deltaTime * 1000), time, _state, _active];
        if (count lc_openTrace == 30) then {
            diag_log text format ["[LCOPEN] trace %1 %2", if (isServer) then {"server"} else {"hc"}, str lc_openTrace];
        };
    };
    if (!lc_openReported) then {
        if (lc_openStarted || {_active} || {lc_openFinished}) then {
            lc_openMaximumFrame = lc_openMaximumFrame max (diag_deltaTime * 1000);
            lc_openFrames = lc_openFrames + 1;
        };
        if (lc_openFinished) then {
            diag_log text format ["[LCOPEN] active %1 max-frame-ms %2 frames %3 run %4 producer %5", if (isServer) then {"server"} else {"hc"}, lc_openMaximumFrame, lc_openFrames, uksf_telemetry_runId, uksf_telemetry_producerId];
            lc_openReported = true;
        };
        if (_active) then {lc_openFinished = true};
    };
    if (count lc_openTrace >= 30 && {lc_openReported || {!(missionNamespace getVariable ["lc_openCapture", true])}}) then {removeMissionEventHandler ["EachFrame", lc_openProbe]};
}];
