#define PREFIX lc
#define COMPONENT owner
#include "\x\cba\addons\main\script_macros_common.hpp"
lc_fnc_ownerWindow = {
    params ["_now"];
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    if (lc_ownerStage >= lc_ownerStages || {lc_ownerStage mod 2 == 0}) then {
        call uksf_telemetry_fnc_captureStop;
    } else {
        private _result = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
        if (_result isNotEqualTo "ok") then {INFO_1("[LCOWNER] RESTART %1",_result)};
        private _mode = (floor (lc_ownerStage / 2)) mod 3;
        if (_mode == 0) then {
            removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
        };
        if (_mode == 1) then {
            removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
            uksf_telemetry_captureFrameHandler = addMissionEventHandler ["EachFrame", {call uksf_telemetry_fnc_captureFrame}];
            removeMissionEventHandler ["EntityCreated", uksf_telemetry_captureCreatedHandler];
            removeMissionEventHandler ["EntityRespawned", uksf_telemetry_captureRespawnedHandler];
            removeMissionEventHandler ["Ended", uksf_telemetry_captureEndedHandler];
            {_x call CBA_fnc_removeEventHandler} forEach uksf_telemetry_captureEventHandlers;
            uksf_telemetry_captureEventHandlers = [];
            {removeMissionEventHandler _x} forEach uksf_telemetry_captureWorldHandlers;
            uksf_telemetry_captureWorldHandlers = [];
            {
                private _unit = _y;
                {_unit removeEventHandler _x} forEach (_unit getVariable ["uksf_telemetry_captureWatchHandlers", []]);
                _unit setVariable ["uksf_telemetry_captureWatchHandlers", []];
            } forEach uksf_telemetry_captureWatched;
            private _zeus = missionNamespace getVariable ["uksf_telemetry_captureZeusHandler", -1];
            if (_zeus >= 0) then {
                ["unit", _zeus] call CBA_fnc_removePlayerEventHandler;
                uksf_telemetry_captureZeusHandler = -1;
            };
        };
    };
    INFO_5("[LCOWNER] WINDOW %1 %2 %3 %4 %5",lc_ownerRole,lc_ownerSlot,lc_ownerStage,_now,_stamp);
};
