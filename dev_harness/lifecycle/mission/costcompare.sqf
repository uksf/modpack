#include "\u\uksf\addons\telemetry\script_component.hpp"

lc_costFieldsNormal = compile preprocessFileLineNumbers "profiled_captureFieldsLive.sqf";
lc_costFieldsConstant = compile preprocessFileLineNumbers "profiled_captureFieldsConstant.sqf";
lc_costFlushNormal = compile preprocessFileLineNumbers "profiled_captureFlushCall.sqf";
lc_costFlushSkip = compile preprocessFileLineNumbers "profiled_captureFlushSkip.sqf";
uksf_telemetry_profiled_captureFrame = compile preprocessFileLineNumbers "profiled_captureFrameCost.sqf";
lc_costEntry = compile preprocessFileLineNumbers "profiled_captureEntryCost.sqf";
lc_costFlush = lc_costFlushNormal;
lc_costVisited = createHashMap;
lc_costBypass = createHashMap;
lc_costBypass set ["fields", 0];
lc_costBypass set ["extension", 0];
lc_costBypass set ["calls", 0];
lc_costBypass set ["formattedBytes", 0];
lc_costParts = ["handler", "world", "reads", "build", "flush"];
lc_costHaveSnapshot = false;
lc_costMode = "off";
lc_costFrames = true;
lc_costFrameMs = 0;
lc_costFrameN = 0;
lc_costFrameSkip = 2;

lc_fnc_costBypass = {
    params ["_name", ["_bytes", 0]];
    lc_costBypass set [_name, (lc_costBypass getOrDefault [_name, 0]) + 1];
    if (_bytes > 0) then {
        lc_costBypass set ["formattedBytes", (lc_costBypass getOrDefault ["formattedBytes", 0]) + _bytes];
    };
};

lc_fnc_costFlush = {
    if (lc_ownerProfileRowsActive) then {
        private _rows = 0;
        {
            {
                if ((_x select 0) isNotEqualTo "#") then {_rows = _rows + 1};
            } forEach _x;
        } forEach (GVAR(captureChunks) + [GVAR(captureChunk)]);
        lc_ownerProfileCounts set ["flushed rows", (lc_ownerProfileCounts getOrDefault ["flushed rows", 0]) + _rows];
    };
    call lc_costFlush;
};

lc_fnc_costModeName = {
    if (lc_ownerStage >= lc_ownerStages || {lc_ownerStage mod 2 == 0}) exitWith {"off"};
    ["normal", "constant", "skip"] select ((floor ((lc_ownerStage - 1) / 2)) mod 3)
};

lc_fnc_costApply = {
    private _mode = call lc_fnc_costModeName;
    if (_mode isEqualTo "constant") then {
        uksf_telemetry_profiled_captureFields = lc_costFieldsConstant;
    } else {
        uksf_telemetry_profiled_captureFields = lc_costFieldsNormal;
    };
    if (_mode isEqualTo "skip") then {
        lc_costFlush = lc_costFlushSkip;
    } else {
        lc_costFlush = lc_costFlushNormal;
    };
    _mode
};

lc_fnc_costTake = {
    private _parts = createHashMap;
    {
        private _sum = uksf_telemetry_profile getOrDefault [_x, [0, 0]];
        _parts set [_x, +_sum];
    } forEach lc_costParts;
    private _taken = createHashMap;
    _taken set ["mode", lc_costMode];
    _taken set ["window", lc_ownerWindow];
    _taken set ["stage", lc_ownerStage];
    _taken set ["parts", _parts];
    _taken set ["fields", lc_costBypass getOrDefault ["fields", 0]];
    _taken set ["extension", lc_costBypass getOrDefault ["extension", 0]];
    _taken set ["bytes", lc_costBypass getOrDefault ["formattedBytes", 0]];
    _taken set ["calls", lc_costBypass getOrDefault ["calls", 0]];
    {
        _taken set [_x, lc_costBypass getOrDefault [_x, 0]];
    } forEach ["position", "direction", "velocity", "weapon", "aim", "animation", "stance", "up"];
    _taken set ["rows", lc_ownerProfileCounts getOrDefault ["flushed rows", 0]];
    _taken set ["watched", lc_ownerProfileCounts getOrDefault ["watched local", -1]];
    _taken set ["frameMs", lc_costFrameMs];
    _taken set ["frameN", lc_costFrameN];
    _taken
};

lc_fnc_costSpan = {
    params ["_then", "_now", "_name"];
    private _before = ((_then get "parts") getOrDefault [_name, [0, 0]]);
    private _after = ((_now get "parts") getOrDefault [_name, [0, 0]]);
    format ["%1 %2", ((_after select 0) - (_before select 0)) * 1000, (_after select 1) - (_before select 1)]
};

lc_fnc_costLog = {
    if (!lc_costHaveSnapshot) exitWith {};
    private _now = call lc_fnc_costTake;
    private _then = lc_costSnapshot;
    private _drain = 0;
    if (missionNamespace getVariable [QGVAR(captureActive), false]) then {
        _drain = count GVAR(captureChunks);
        if (GVAR(captureChunk) isNotEqualTo []) then {_drain = _drain + 1};
    };
    private _visitedIds = keys lc_costVisited;
    _visitedIds sort true;
    private _line = format [
        "[LCCOST] %1 %2 %3 %4 %5 handler %6 world %7 reads %8 build %9 flush %10 whole %11 %12 rows %13 fields %14 extension %15 bytes %16 calls %17 watched %18 drain %19 position %20 direction %21 velocity %22 weapon %23 aim %24 animation %25 stance %26 up %27 visited %28",
        lc_ownerRole,
        lc_ownerSlot,
        _then get "window",
        _then get "mode",
        _then get "stage",
        [_then, _now, "handler"] call lc_fnc_costSpan,
        [_then, _now, "world"] call lc_fnc_costSpan,
        [_then, _now, "reads"] call lc_fnc_costSpan,
        [_then, _now, "build"] call lc_fnc_costSpan,
        [_then, _now, "flush"] call lc_fnc_costSpan,
        (_now get "frameMs") - (_then get "frameMs"),
        (_now get "frameN") - (_then get "frameN"),
        (_now get "rows") - (_then get "rows"),
        (_now get "fields") - (_then get "fields"),
        (_now get "extension") - (_then get "extension"),
        (_now get "bytes") - (_then get "bytes"),
        (_now get "calls") - (_then get "calls"),
        _then get "watched",
        _drain,
        (_now get "position") - (_then get "position"),
        (_now get "direction") - (_then get "direction"),
        (_now get "velocity") - (_then get "velocity"),
        (_now get "weapon") - (_then get "weapon"),
        (_now get "aim") - (_then get "aim"),
        (_now get "animation") - (_then get "animation"),
        (_now get "stance") - (_then get "stance"),
        (_now get "up") - (_then get "up"),
        count _visitedIds
    ];
    INFO(_line);
    for "_start" from 0 to (count _visitedIds - 1) step 50 do {
        private _visitLine = format ["[LCCOSTVISIT] %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, _then get "window", _then get "stage", (_visitedIds select [_start, 50]) joinString ","];
        INFO(_visitLine);
    };
};

lc_ownerCostWindow = lc_fnc_ownerWindow;
lc_fnc_ownerWindow = {
    params ["_now"];
    call lc_fnc_costLog;
    lc_costVisited = createHashMap;
    lc_costMode = call lc_fnc_costApply;
    [_now] call lc_ownerCostWindow;
    lc_costSnapshot = call lc_fnc_costTake;
    lc_costHaveSnapshot = true;
};
