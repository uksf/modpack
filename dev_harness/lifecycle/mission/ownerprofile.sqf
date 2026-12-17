#define PREFIX lc
#define COMPONENT owner
#include "\x\cba\addons\main\script_macros_common.hpp"
{
    missionNamespace setVariable [format ["uksf_telemetry_profiled_%1", _x], compile preprocessFileLineNumbers format ["profiled_%1.sqf", _x]];
} forEach ["captureFrame", "captureRing", "captureEntry", "captureFields", "captureSample"];
uksf_telemetry_profile = createHashMap;
lc_ownerProfileCounts = createHashMap;
lc_ownerProfileRowsActive = false;
lc_fnc_ownerWindow = {
    params ["_now"];
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    if (lc_ownerStage >= lc_ownerStages || {lc_ownerStage mod 2 == 0}) then {
        call uksf_telemetry_fnc_captureStop;
        lc_ownerProfileRowsActive = false;
    } else {
        lc_ownerProfileRowsActive = true;
        private _result = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
        if (_result isNotEqualTo "ok") then {INFO_1("[LCOWNER] RESTART %1",_result)};
        lc_ownerProfileCounts set ["watched local", {local _x} count values uksf_telemetry_captureWatched];
        removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
        uksf_telemetry_captureFrameHandler = addMissionEventHandler ["EachFrame", {
            private _handlerStart = diag_tickTime;
            call uksf_telemetry_profiled_captureFrame;
            private _worldStart = diag_tickTime;
            call uksf_telemetry_fnc_captureWorld;
            private _end = diag_tickTime;
            {
                _x params ["_part", "_seconds"];
                private _sum = uksf_telemetry_profile getOrDefault [_part, [0, 0]];
                uksf_telemetry_profile set [_part, [(_sum select 0) + _seconds, (_sum select 1) + 1]];
            } forEach [["world", _end - _worldStart], ["handler", _end - _handlerStart]];
        }];
    };
    INFO_5("[LCOWNER] WINDOW %1 %2 %3 %4 %5",lc_ownerRole,lc_ownerSlot,lc_ownerStage,_now,_stamp);
};
lc_fnc_ownerProfileReport = {
    {
        INFO_5("[LCPROFILE] %1 %2 %3 %4 %5",lc_ownerRole,lc_ownerSlot,_x,(_y select 0) * 1000,_y select 1);
    } forEach uksf_telemetry_profile;
    INFO_3("[LCPROFILE] %1 %2 end %3",lc_ownerRole,lc_ownerSlot,count uksf_telemetry_profile);
};
