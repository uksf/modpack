private _role = if (isServer) then {"server"} else {"hc"};
waitUntil {sleep 0.1; !isNil "lc_ownerHandler" && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]}};
lc_fnc_ownerScheduleFrame = {};
lc_stillNoiseCounts = [0, 0, 0, 0, 0];
lc_stillNoisePrevious = createHashMap;
lc_stillMeasuredSample = {
    params ["_entry", "_fields", "_now", "_stamp"];
    private _precise = "";
    private _rounded = "";
    isNil {
        toFixed 8;
        _precise = str (_fields select [0, 13]);
        toFixed 4;
        _rounded = str (_fields select [0, 13]);
        toFixed -1;
    };
    private _previous = lc_stillNoisePrevious getOrDefault [_fields select 0, []];
    lc_stillNoiseCounts set [0, (lc_stillNoiseCounts select 0) + 1];
    if (_rounded isEqualTo (_entry select 3) && {_now - (_entry select 4) < 5}) then {
        lc_stillNoiseCounts set [1, (lc_stillNoiseCounts select 1) + 1];
    };
    if (_previous isNotEqualTo []) then {
        lc_stillNoiseCounts set [2, (lc_stillNoiseCounts select 2) + 1];
        if (_precise isNotEqualTo (_previous select 0) && {_rounded isEqualTo (_previous select 1)}) then {
            lc_stillNoiseCounts set [3, (lc_stillNoiseCounts select 3) + 1];
        };
    };
    if (_rounded isNotEqualTo (_entry select 3) && {(_entry select 5) isNotEqualTo []}) then {
        lc_stillNoiseCounts set [4, (lc_stillNoiseCounts select 4) + 1];
    };
    lc_stillNoisePrevious set [_fields select 0, [_precise, _rounded]];
    _this call uksf_telemetry_fnc_captureSample;
};
private _frameCode = preprocessFileLineNumbers "\u\uksf\addons\telemetry\functions\fnc_captureFrame.sqf";
private _sampleName = "uksf_telemetry_fnc_captureSample";
private _sampleOffset = _frameCode find _sampleName;
if (_sampleOffset < 0) exitWith {diag_log "[STILLNOISE] frame instrumentation unavailable"};
private _measuredCode = (_frameCode select [0, _sampleOffset]) + "lc_stillMeasuredSample" + (_frameCode select [_sampleOffset + count _sampleName]);
lc_stillMeasuredFrame = compile _measuredCode;
removeMissionEventHandler ["EachFrame", uksf_telemetry_captureFrameHandler];
uksf_telemetry_captureFrameHandler = addMissionEventHandler ["EachFrame", {
    call lc_stillMeasuredFrame;
    if (isServer && {diag_tickTime - uksf_telemetry_captureLastWorld >= 10}) then {
        uksf_telemetry_captureLastWorld = diag_tickTime;
        [19, [daytime, overcast, rain, fog, wind select 0, wind select 1]] call uksf_telemetry_fnc_eventEmit;
    };
}];
private _eligible = (missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x && {_x isKindOf "CAManBase"} && {isNull objectParent _x}};
private _unit = _eligible select 0;
_unit disableAI "MOVE";
doStop _unit;
_unit setVelocity [0, 0, 0];
diag_log format ["[STILLNOISE] still role=%1 owner=%2 id=%3 utc=%4 position=%5", _role, clientOwner, netId _unit, systemTimeUTC, getPosASL _unit];
sleep 25;
private _before = getPosATL _unit;
_unit setPosATL (_before vectorAdd [2, 0, 0]);
diag_log format ["[STILLNOISE] moved role=%1 owner=%2 id=%3 utc=%4 position=%5", _role, clientOwner, netId _unit, systemTimeUTC, getPosASL _unit];
sleep 12;
isNil {
    call uksf_telemetry_fnc_captureStop;
    diag_log format ["[STILLNOISE] result role=%1 owner=%2 counts=%3", _role, clientOwner, lc_stillNoiseCounts];
};
private _seal = "uksf" callExtension ["telemetrySeal", []];
diag_log format ["[STILLNOISE] seal role=%1 owner=%2 result=%3", _role, clientOwner, _seal];
