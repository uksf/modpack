lc_ownerSchedule = [];
lc_ownerCursor = 0;
lc_ownerInterval = 1 / (lc_ownerCapture select 0);
lc_ownerRowMode = lc_ownerCapture param [11, "keep"];
lc_ownerSpread = lc_ownerCapture param [12, true];
lc_fnc_ownerScheduleReset = {
    params ["_now"];
    private _objects = (missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x};
    lc_ownerSchedule = [];
    {lc_ownerSchedule pushBack [_x, _now + ([0, _forEachIndex * lc_ownerInterval / ((count _objects) max 1)] select lc_ownerSpread), -1]} forEach _objects;
    lc_ownerCursor = 0;
    lc_ownerDeferredUntil = -1;
};
lc_fnc_ownerScheduleFrame = {
    params ["_now", ["_benchmark", false]];
    private _count = count lc_ownerSchedule;
    private _cap = if (_benchmark || !lc_ownerSpread) then {_count} else {(ceil (1.5 * _count * (lc_ownerCapture select 0) * diag_deltaTime)) max 1};
    private _read = 0;
    private _late = 0;
    private _deferred = 0;
    private _stamp = systemTimeUTC select [3, 4];
    while {_read < _cap && {_read < _count} && {_now >= ((lc_ownerSchedule select lc_ownerCursor) select 1)}} do {
        private _entry = lc_ownerSchedule select lc_ownerCursor;
        _entry params ["_unit", "_due", "_previous"];
        private _isLate = _previous >= 0 && {_now - _previous > 1.5 * lc_ownerInterval};
        if (_isLate) then {_late = _late + 1};
        if (_due <= lc_ownerDeferredUntil && {_previous < lc_ownerDeferredUntil}) then {_deferred = _deferred + 1};
        if (lc_ownerRowMode != "empty") then {
            private _row = [_stamp, netId _unit, (getPosASL _unit) apply {_x toFixed 2}, vectorDir _unit, velocity _unit, animationState _unit, stance _unit, _isLate, _now * 1000, missionNamespace getVariable ["lc_ownerStage", 0]];
            if (lc_ownerRowMode == "keep") then {lc_ownerRows pushBack _row};
        };
        _entry set [1, (_due + lc_ownerInterval) max _now];
        _entry set [2, _now];
        lc_ownerCursor = (lc_ownerCursor + 1) mod _count;
        _read = _read + 1;
    };
    if (_read == _cap && {_read < _count} && {_now >= ((lc_ownerSchedule select lc_ownerCursor) select 1)}) then {lc_ownerDeferredUntil = _now};
    if (!_benchmark) then {lc_ownerTimes pushBack [diag_frameNo, _read, _late, _deferred, missionNamespace getVariable ["lc_ownerStage", 0]]};
};
lc_fnc_ownerBenchmark = {
    private _now = diag_tickTime;
    [_now] call lc_fnc_ownerScheduleReset;
    private _count = count lc_ownerSchedule;
    private _start = diag_tickTime;
    for "_i" from 1 to 2000 do {
        _now = _now + lc_ownerInterval;
        [_now, true] call lc_fnc_ownerScheduleFrame;
        lc_ownerRows = [];
    };
    private _elapsed = diag_tickTime - _start;
    diag_log text format ["[LCOWNER] BENCH %1 %2 %3 %4", lc_ownerRole, lc_ownerSlot, _count, _elapsed];
};
