{
    missionNamespace setVariable [format ["uksf_telemetry_profiled_%1", _x], compile preprocessFileLineNumbers format ["profiled_%1.sqf", _x]];
} forEach ["captureFrame", "captureRing", "captureEntry", "captureFields", "captureSample"];
uksf_telemetry_profile = createHashMap;
lc_fnc_ownerWindow = {
    params ["_now"];
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    if (lc_ownerStage >= lc_ownerStages || {lc_ownerStage mod 2 == 0}) then {
        call uksf_telemetry_fnc_captureStop;
    } else {
        private _result = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
        if (_result isNotEqualTo "ok") then {diag_log text format ["[LCOWNER] RESTART %1", _result]};
        removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
        uksf_telemetry_captureFrameHandler = addMissionEventHandler ["EachFrame", {
            call uksf_telemetry_profiled_captureFrame;
            call uksf_telemetry_fnc_captureWorld;
        }];
    };
    diag_log text format ["[LCOWNER] WINDOW %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, lc_ownerStage, _now, _stamp];
};
lc_fnc_ownerProfileReport = {
    {
        diag_log text format ["[LCPROFILE] %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, _x, (_y select 0) * 1000, _y select 1];
    } forEach uksf_telemetry_profile;
    diag_log text format ["[LCPROFILE] %1 %2 end %3", lc_ownerRole, lc_ownerSlot, count uksf_telemetry_profile];
};
