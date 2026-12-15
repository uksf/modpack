if (hasInterface) exitWith {};
lc_openMaximumFrame = 0;
lc_openFrames = 0;
lc_openProbe = addMissionEventHandler ["EachFrame", {
    lc_openMaximumFrame = lc_openMaximumFrame max (diag_deltaTime * 1000);
    lc_openFrames = lc_openFrames + 1;
    if (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) then {
        diag_log text format ["[LCOPEN] active %1 max-frame-ms %2 frames %3 run %4 producer %5", if (isServer) then {"server"} else {"hc"}, lc_openMaximumFrame, lc_openFrames, uksf_telemetry_runId, uksf_telemetry_producerId];
        removeMissionEventHandler ["EachFrame", lc_openProbe];
    };
}];
