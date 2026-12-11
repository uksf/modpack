lc_ownerRings = [];
lc_ownerInterval = 1 / (lc_ownerCapture select 0);
lc_ownerInfantryHz = lc_ownerCapture param [14, 0];
lc_ownerRowMode = lc_ownerCapture param [11, "ext100"];
lc_ownerSpread = lc_ownerCapture param [12, true];
lc_ownerExt = lc_ownerRowMode in ["ext", "ext100"];
lc_ownerExtRows = [];
lc_ownerExtBatch = [];
lc_ownerExtStamp = [0, 0, 0, 0];
lc_ownerExtLast = -1;
lc_ownerExtOpen = false;
lc_fnc_ownerRing = {
    params ["_objects", "_interval", "_now"];
    private _entries = [];
    {_entries pushBack [_x, _now + ([0, _forEachIndex * _interval / ((count _objects) max 1)] select lc_ownerSpread), -1]} forEach _objects;
    [_entries, 0, _interval, -1]
};
lc_fnc_ownerExtChunk = {
    if (!isNil "uksf_telemetry_fnc_captureStart") exitWith {};
    params ["_stamp", "_rows"];
    private _sent = 0;
    while {_sent < count _rows} do {
        private _chunk = [];
        private _size = 2;
        while {_sent < count _rows && {_size < 16384}} do {
            private _row = _rows select _sent;
            private _next = 320;
            if (_chunk isNotEqualTo [] && {_size + _next > 16384}) exitWith {};
            _chunk pushBack _row;
            _size = _size + _next;
            _sent = _sent + 1;
        };
        isNil {
            toFixed 4;
            "uksf" callExtension ["telemetry", [_stamp, _chunk]];
            toFixed -1;
        };
    };
};
lc_fnc_ownerExtFlush = {
    if (lc_ownerExtBatch isEqualTo []) exitWith {};
    [lc_ownerExtStamp, lc_ownerExtBatch] call lc_fnc_ownerExtChunk;
    lc_ownerExtBatch = [];
};
lc_fnc_ownerExtOpen = {
    if (!isNil "uksf_telemetry_fnc_captureStart") exitWith {"ok"};
    if (lc_ownerExtOpen) exitWith {"ok"};
    private _run = missionNamespace getVariable ["lc_persistenceKey", "ownercap"];
    private _producer = if (lc_ownerRole == "server" || {lc_ownerSlot == "server"}) then {1} else {if (lc_ownerSlot == "Jarvis") then {2} else {if (lc_ownerSlot == "TheVision" || {lc_ownerSlot == "Ultron"}) then {3} else {-1}}};
    if (_producer < 1) exitWith {
        diag_log text format ["[LCOWNER] EXT open refused %1 %2", lc_ownerRole, lc_ownerSlot];
        "error: producer"
    };
    private _result = "";
    private _openUntil = diag_tickTime + 30;
    waitUntil {
        _result = "uksf" callExtension ["telemetryOpen", [_run, _producer, lc_ownerRole]];
        if (_result isEqualType []) then {_result = _result select 0};
        _result isEqualTo "ok" || {_result find "busy" < 0} || {diag_tickTime >= _openUntil}
    };
    lc_ownerExtOpen = _result isEqualTo "ok";
    diag_log text format ["[LCOWNER] EXT open %1 producer %2", _result, _producer];
    _result
};
lc_fnc_ownerExtSeal = {
    if (!isNil "uksf_telemetry_fnc_captureStart") exitWith {};
    if (!lc_ownerExtOpen) exitWith {};
    call lc_fnc_ownerExtFlush;
    private _seal = "uksf" callExtension ["telemetrySeal", []];
    if (_seal isEqualType []) then {_seal = _seal select 0};
    private _status = "";
    private _until = diag_tickTime + 30;
    waitUntil {
        _status = "uksf" callExtension ["telemetryStatus", []];
        if (_status isEqualType []) then {_status = _status select 0};
        (_status find """sealed""") == 1 || {(_status find """error""") == 1} || {diag_tickTime >= _until}
    };
    diag_log text format ["[LCOWNER] EXT %1", _status];
    lc_ownerExtOpen = false;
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
    if (lc_ownerExt) then {call lc_fnc_ownerExtOpen};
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
            if (lc_ownerExt) then {
                private _parent = objectParent _unit;
                private _pos = getPosASL _unit;
                private _dir = vectorDir _unit;
                private _vel = velocity _unit;
                private _row = [0, netId _unit, _pos select 0, _pos select 1, _pos select 2, _dir select 0, _dir select 1, _dir select 2, _vel select 0, _vel select 1, _vel select 2, animationState _unit, stance _unit, if (isNull _parent) then {""} else {netId _parent}, [0, 1] select _isLate];
                if (lc_ownerRowMode == "ext100" && {!_benchmark}) then {
                    if (lc_ownerExtBatch isEqualTo []) then {lc_ownerExtStamp = _stamp};
                    lc_ownerExtBatch pushBack _row;
                } else {
                    lc_ownerExtRows pushBack _row;
                };
            } else {
                private _row = [_stamp, netId _unit, (getPosASL _unit) apply {_x toFixed 2}, vectorDir _unit, velocity _unit, animationState _unit, stance _unit, _isLate, _now * 1000, missionNamespace getVariable ["lc_ownerStage", 0]];
                if (lc_ownerRowMode == "keep") then {lc_ownerRows pushBack _row};
            };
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
    if (lc_ownerExt && {lc_ownerRowMode != "ext100" || _benchmark}) then {
        if (lc_ownerExtRows isNotEqualTo []) then {
            [_stamp, lc_ownerExtRows] call lc_fnc_ownerExtChunk;
            lc_ownerExtRows = [];
        };
    };
    if (lc_ownerRowMode == "ext100" && {!_benchmark} && {diag_tickTime - lc_ownerExtLast >= 0.1}) then {
        call lc_fnc_ownerExtFlush;
        lc_ownerExtLast = diag_tickTime;
    };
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
