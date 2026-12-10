lc_ownerRings = [];
lc_ownerInterval = 1 / (lc_ownerCapture select 0);
lc_ownerInfantryHz = lc_ownerCapture param [14, 0];
lc_ownerRowMode = lc_ownerCapture param [11, "keep"];
lc_ownerSpread = lc_ownerCapture param [12, true];
lc_fnc_ownerRing = {
    params ["_objects", "_interval", "_now"];
    private _entries = [];
    {_entries pushBack [_x, _now + ([0, _forEachIndex * _interval / ((count _objects) max 1)] select lc_ownerSpread), -1]} forEach _objects;
    [_entries, 0, _interval, -1]
};
lc_fnc_ownerScheduleReset = {
    params ["_now"];
    private _objects = (missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x};
    lc_ownerRings = if (lc_ownerInfantryHz > 0) then {
        private _infantry = _objects select {_x isKindOf "CAManBase" && {isNull objectParent _x}};
        [[_objects - _infantry, lc_ownerInterval, _now] call lc_fnc_ownerRing, [_infantry, 1 / lc_ownerInfantryHz, _now] call lc_fnc_ownerRing]
    } else {
        [[_objects, lc_ownerInterval, _now] call lc_fnc_ownerRing]
    };
    diag_log text format ["[LCOWNER] RINGS %1", lc_ownerRings apply {[count (_x select 0), _x select 2]}];
};
lc_fnc_ownerRingFrame = {
    params ["_ring", "_now", "_benchmark", "_stamp"];
    _ring params ["_entries", "_cursor", "_interval", "_deferredUntil"];
    private _count = count _entries;
    if (_count == 0) exitWith {[0, 0, 0]};
    private _cap = if (_benchmark || !lc_ownerSpread) then {_count} else {(ceil (1.5 * _count / _interval * diag_deltaTime)) max 1};
    private _read = 0;
    private _late = 0;
    private _deferred = 0;
    while {_read < _cap && {_read < _count} && {_now >= ((_entries select _cursor) select 1)}} do {
        private _entry = _entries select _cursor;
        _entry params ["_unit", "_due", "_previous"];
        private _isLate = _previous >= 0 && {_now - _previous > 1.5 * _interval};
        if (_isLate) then {_late = _late + 1};
        if (_due <= _deferredUntil && {_previous < _deferredUntil}) then {_deferred = _deferred + 1};
        if (lc_ownerRowMode != "empty") then {
            private _row = [_stamp, netId _unit, (getPosASL _unit) apply {_x toFixed 2}, vectorDir _unit, velocity _unit, animationState _unit, stance _unit, _isLate, _now * 1000, missionNamespace getVariable ["lc_ownerStage", 0]];
            if (lc_ownerRowMode == "keep") then {lc_ownerRows pushBack _row};
        };
        _entry set [1, (_due + _interval) max _now];
        _entry set [2, _now];
        _cursor = (_cursor + 1) mod _count;
        _read = _read + 1;
    };
    if (_read == _cap && {_read < _count} && {_now >= ((_entries select _cursor) select 1)}) then {_ring set [3, _now]};
    _ring set [1, _cursor];
    [_read, _late, _deferred]
};
lc_fnc_ownerScheduleFrame = {
    params ["_now", ["_benchmark", false]];
    private _stamp = systemTimeUTC select [3, 4];
    private _totals = [0, 0, 0];
    {
        private _counts = [_x, _now, _benchmark, _stamp] call lc_fnc_ownerRingFrame;
        {_totals set [_forEachIndex, (_totals select _forEachIndex) + _x]} forEach _counts;
    } forEach lc_ownerRings;
    if (!_benchmark) then {lc_ownerTimes pushBack [diag_frameNo, _totals select 0, _totals select 1, _totals select 2, missionNamespace getVariable ["lc_ownerStage", 0]]};
};
lc_fnc_ownerBenchmark = {
    private _now = diag_tickTime;
    [_now] call lc_fnc_ownerScheduleReset;
    private _count = 0;
    {_count = _count + count (_x select 0)} forEach lc_ownerRings;
    private _start = diag_tickTime;
    for "_i" from 1 to 2000 do {
        _now = _now + lc_ownerInterval;
        [_now, true] call lc_fnc_ownerScheduleFrame;
        lc_ownerRows = [];
    };
    private _elapsed = diag_tickTime - _start;
    diag_log text format ["[LCOWNER] BENCH %1 %2 %3 %4", lc_ownerRole, lc_ownerSlot, _count, _elapsed];
};
