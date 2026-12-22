#define PREFIX uksf
#define COMPONENT telemetry_test
#include "\x\cba\addons\main\script_macros_common.hpp"
params ["_run", "_case", "_payload"];
private _result = ["the sampler ring check did not finish"];
isNil {
    private _failures = [];
    private _figures = [];
    private _frame = 1 / 60;
    private _sample = {
        params ["_entry", "_now"];
        uksf_telemetry_testSamples pushBack [_entry select 0, _now];
        _entry select 1
    };
    private _rings = {
        params ["_ringIndex", "_previousTimes"];
        private _made = [[[], 0.05], [[], 0.2], [[], 1]];
        {((_made select _ringIndex) select 0) pushBack [_forEachIndex, _ringIndex, _x]} forEach _previousTimes;
        _made
    };
    private _run = {
        params ["_made", "_start", "_deltaTimes"];
        uksf_telemetry_testSamples = [];
        private _now = _start;
        {
            _now = _now + _x;
            private _time = _now;
            private _deltaTime = _x;
            {[_made, _forEachIndex, _time, _deltaTime, _sample] call uksf_telemetry_fnc_captureRing} forEach _made;
        } forEach _deltaTimes;
        uksf_telemetry_testSamples
    };
    private _cycle = [];
    for "_i" from 1 to 12 do {_cycle pushBack _frame};
    private _costs = [];
    {
        private _count = _x;
        private _previousTimes = [];
        for "_i" from 1 to _count do {_previousTimes pushBack -1};
        private _made = [1, _previousTimes] call _rings;
        [_made, 0, _cycle] call _run;
        private _began = diag_tickTime;
        private _samples = 0;
        for "_pass" from 1 to 10 do {
            _samples = _samples + count ([_made, _pass, _cycle] call _run);
        };
        private _cost = (diag_tickTime - _began) / 10;
        _costs pushBack _cost;
        _figures pushBack format ["%1 entries: %2 samples per cycle, %3 ms per cycle", _count, _samples / 10, (_cost * 1000) toFixed 2];
        if (abs (_samples / 10 - _count) > 1) then {_failures pushBack format ["%1 entries sampled %2 times per 5 Hz cycle", _count, _samples / 10]};
    } forEach [2000, 4000];
    if ((_costs select 1) > 2.6 * (_costs select 0)) then {
        _failures pushBack format ["doubling entries raised cycle cost from %1 ms to %2 ms", ((_costs select 0) * 1000) toFixed 2, ((_costs select 1) * 1000) toFixed 2];
    };

    private _frames = [];
    for "_i" from 1 to 180 do {_frames pushBack _frame};
    private _taken = [[2, [8.0, 9.7]] call _rings, 10.1 - _frame, _frames] call _run;
    {
        private _id = _x;
        private _times = (_taken select {(_x select 0) isEqualTo _id}) apply {_x select 1};
        if (_times isEqualTo [] || {(_times select 0) > 11.1 + _frame}) then {_failures pushBack format ["entry %1 was not sampled within one interval of 10.1: %2", _id, _times]};
        for "_i" from 1 to (count _times - 1) do {
            private _gap = (_times select _i) - (_times select (_i - 1));
            if (abs (_gap - 1) > 2 * _frame) then {_failures pushBack format ["entry %1 gap %2 s at %3", _id, _gap toFixed 3, (_times select _i) toFixed 3]};
        };
    } forEach [0, 1];

    private _long = [2, [8.0]] call _rings;
    private _first = +([_long, 8.0, [2.0]] call _run);
    if (count _first != 1) then {_failures pushBack format ["a long frame sampled one overdue entry %1 times", count _first]};
    private _after = [_long, 10.0, _frames] call _run;
    if (_after isNotEqualTo [] && {((_after select 0) select 1) < 11 - _frame}) then {_failures pushBack format ["after a long frame the entry was sampled again at %1", ((_after select 0) select 1) toFixed 3]};

    private _moving = [[[], 0.05], [[], 0.2], [[], 1]];
    for "_i" from 0 to 99 do {
        ((_moving select 0) select 0) pushBack [_i, 2, -1];
        ((_moving select 2) select 0) pushBack [100 + _i, 0, -1];
    };
    private _moved = [_moving, 0, [0.2, 1.1, 1.1, 0.05]] call _run;
    private _keys = _moved apply {str _x};
    if (count (_keys arrayIntersect _keys) != count _keys) then {_failures pushBack "an entry moving between rings was sampled twice in one frame"};

    {INFO_1("[sampler-ring] %1",_x)} forEach (_figures + _failures);
    _result = _failures;
};
_result
