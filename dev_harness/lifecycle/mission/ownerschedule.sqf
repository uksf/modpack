lc_ownerSchedule = [];
lc_ownerCursor = 0;
lc_ownerBudget = (lc_ownerCapture param [7, 0.3]) / 1000;
lc_ownerInterval = 1 / (lc_ownerCapture select 0);
lc_fnc_ownerScheduleReset = {
    params ["_now"];
    private _objects = (missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x};
    lc_ownerSchedule = [];
    {lc_ownerSchedule pushBack [_x, _now + _forEachIndex * lc_ownerInterval / ((count _objects) max 1), -1]} forEach _objects;
    lc_ownerCursor = 0;
    diag_log text format ["[LCOWNER] SCHEDULE count=%1 now=%2 first=%3 budget=%4 interval=%5", count lc_ownerSchedule, _now, lc_ownerSchedule param [0, []], lc_ownerBudget, lc_ownerInterval];
};
lc_fnc_ownerScheduleFrame = {
    params ["_now"];
    private _start = diag_tickTime;
    private _count = count lc_ownerSchedule;
    private _read = 0;
    private _late = 0;
    private _skipped = 0;
    private _stamp = systemTimeUTC select [3, 4];
    private _checked = 0;
    while {_checked < _count} do {
        private _index = (lc_ownerCursor + _checked) mod _count;
        private _entry = lc_ownerSchedule select _index;
        _entry params ["_unit", "_due", "_previous"];
        if (_now >= _due && {local _unit}) then {
            if (diag_tickTime - _start < lc_ownerBudget) then {
                private _isLate = _previous >= 0 && {_now - _previous > 1.5 * lc_ownerInterval};
                if (_isLate) then {_late = _late + 1};
                lc_ownerRows pushBack [_stamp, netId _unit, (getPosASL _unit) apply {_x toFixed 2}, vectorDir _unit, velocity _unit, animationState _unit, stance _unit, _isLate, _now * 1000, missionNamespace getVariable ["lc_ownerStage", 0]];
                _entry set [1, _due + lc_ownerInterval];
                _entry set [2, _now];
                _read = _read + 1;
            } else {
                _skipped = _skipped + 1;
            };
        };
        _checked = _checked + 1;
    };
    if (_count > 0) then {lc_ownerCursor = (lc_ownerCursor + (_read max 1)) mod _count};
    lc_ownerTimes pushBack [(diag_tickTime - _start) * 1000, _read, _late, _skipped, missionNamespace getVariable ["lc_ownerStage", 0]];
};
