{
    missionNamespace setVariable [format ["uksf_telemetry_profiled_%1", _x], compile preprocessFileLineNumbers format ["profiled_%1.sqf", _x]];
} forEach ["captureFrame", "captureRing", "captureEntry", "captureFields", "captureSample"];
uksf_telemetry_profile = createHashMap;
lc_ownerProfileCounts = createHashMap;
lc_ownerProfileRowsActive = false;
lc_ownerProfileFlush = uksf_telemetry_fnc_captureFlush;
uksf_telemetry_fnc_captureFlush = {
    if (lc_ownerProfileRowsActive) then {
        private _rows = 0;
        {_rows = _rows + count (_x select 1)} forEach uksf_telemetry_captureFrames;
        lc_ownerProfileCounts set ["flushed rows", (lc_ownerProfileCounts getOrDefault ["flushed rows", 0]) + _rows];
    };
    call lc_ownerProfileFlush;
};
lc_ownerProfileCounted = [];
lc_ownerProfileUnitEvents = ["Local", "Deleted", "Killed", "FiredMan", "GetInMan", "SeatSwitchedMan", "GetOutMan"];
lc_ownerProfileCbaEvents = ["ace_medical_woundReceived", "ace_vehicle_damage_damageApplied", "ace_unconscious", "ace_cardiacArrest", "ace_coma", "ace_explosives_place", "ace_explosives_defuse"];
lc_fnc_ownerProfileCount = {
    params ["_name"];
    lc_ownerProfileCounts set [_name, (lc_ownerProfileCounts getOrDefault [_name, 0]) + 1];
};
{
    private _event = _x;
    [_event, compile format ["['cba %1'] call lc_fnc_ownerProfileCount", _event]] call CBA_fnc_addEventHandler;
} forEach lc_ownerProfileCbaEvents;
addMissionEventHandler ["EntityCreated", {
    if (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) then {["mission EntityCreated"] call lc_fnc_ownerProfileCount};
}];
lc_fnc_ownerProfileWatch = {
    {
        private _unit = _y;
        if (isNull _unit) then {continue};
        private _handlers = lc_ownerProfileUnitEvents apply {
            [_x, _unit addEventHandler [_x, compile format ["if (missionNamespace getVariable ['uksf_telemetry_captureActive', false]) then {['unit %1'] call lc_fnc_ownerProfileCount}", _x]]]
        };
        lc_ownerProfileCounted pushBack [_unit, _handlers];
    } forEach uksf_telemetry_captureWatched;
    lc_ownerProfileCounts set ["watched", count uksf_telemetry_captureWatched];
    private _localCount = 0;
    {if (local _y) then {_localCount = _localCount + 1}} forEach uksf_telemetry_captureWatched;
    lc_ownerProfileCounts set ["watched local", _localCount];
};
lc_fnc_ownerProfileUnwatch = {
    {
        _x params ["_unit", "_handlers"];
        if (!isNull _unit) then {{_unit removeEventHandler _x} forEach _handlers};
    } forEach lc_ownerProfileCounted;
    lc_ownerProfileCounted = [];
};
lc_fnc_ownerWindow = {
    params ["_now"];
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    if (lc_ownerStage >= lc_ownerStages || {lc_ownerStage mod 2 == 0}) then {
        if (lc_ownerStage > 0) then {
            private _seconds = _now - lc_ownerProfileWindowStart;
            lc_ownerProfileCounts set ["capture seconds", (lc_ownerProfileCounts getOrDefault ["capture seconds", 0]) + _seconds];
        };
        call lc_fnc_ownerProfileUnwatch;
        call uksf_telemetry_fnc_captureStop;
        lc_ownerProfileRowsActive = false;
    } else {
        lc_ownerProfileRowsActive = true;
        private _result = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
        if (_result isNotEqualTo "ok") then {diag_log text format ["[LCOWNER] RESTART %1", _result]};
        call lc_fnc_ownerProfileWatch;
        lc_ownerProfileWindowStart = _now;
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
    diag_log text format ["[LCOWNER] WINDOW %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, lc_ownerStage, _now, _stamp];
};
lc_fnc_ownerProfileReport = {
    {
        diag_log text format ["[LCPROFILE] %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, _x, (_y select 0) * 1000, _y select 1];
    } forEach uksf_telemetry_profile;
    {
        diag_log text format ["[LCCOUNT] %1 %2 %3 %4", lc_ownerRole, lc_ownerSlot, str _x, _y];
    } forEach lc_ownerProfileCounts;
    diag_log text format ["[LCPROFILE] %1 %2 end %3", lc_ownerRole, lc_ownerSlot, count uksf_telemetry_profile];
};
