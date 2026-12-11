private _role = if (isServer) then {"server"} else {"hc"};
waitUntil {sleep 0.1; !isNil "lc_ownerHandler" && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]}};
lc_fnc_ownerScheduleFrame = {};
removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
private _stage = 0;
diag_log format ["[STILLBENCH] window role=%1 owner=%2 stage=%3 time=%4 active=%5", _role, clientOwner, _stage, diag_tickTime, missionNamespace getVariable ["uksf_telemetry_captureActive", false]];
while {_stage < lc_ownerStages} do {
    waitUntil {sleep 0.01; lc_ownerStage > _stage};
    _stage = lc_ownerStage;
    if (_stage < lc_ownerStages) then {
        if (_stage mod 2 == 1) then {
            uksf_telemetry_captureFrameHandler = addMissionEventHandler ["EachFrame", {
                call uksf_telemetry_fnc_captureFrame;
                if (isServer && {diag_tickTime - uksf_telemetry_captureLastWorld >= 10}) then {
                    uksf_telemetry_captureLastWorld = diag_tickTime;
                    [19, [daytime, overcast, rain, fog, wind select 0, wind select 1]] call uksf_telemetry_fnc_eventEmit;
                };
            }];
        } else {
            removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
        };
        diag_log format ["[STILLBENCH] window role=%1 owner=%2 stage=%3 time=%4 active=%5", _role, clientOwner, _stage, diag_tickTime, missionNamespace getVariable ["uksf_telemetry_captureActive", false]];
    };
};
isNil {call uksf_telemetry_fnc_captureStop};
private _seal = "uksf" callExtension ["telemetrySeal", []];
diag_log format ["[STILLBENCH] seal role=%1 owner=%2 result=%3", _role, clientOwner, _seal];
