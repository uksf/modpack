#include "\u\uksf\addons\collector\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and flush batches every 100 ms.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_collector_fnc_captureFrame
*/
private _now = diag_tickTime;
private _utc = systemTimeUTC;
private _stamp = (_utc select 3) * 3600000 + (_utc select 4) * 60000 + (_utc select 5) * 1000 + (_utc select 6);
if (GVAR(captureRows) isEqualTo []) then {GVAR(captureStamp) = _stamp};
{
    _x params ["_entries", "_interval"];
    private _count = count _entries;
    private _cap = (ceil (1.5 * _count / _interval * diag_deltaTime)) max 1;
    private _read = 0;
    while {_read < _cap && {_entries isNotEqualTo []} && {_now >= ((_entries select 0) select 1)}} do {
        private _entry = _entries deleteAt 0;
        _entry params ["_unit", "_due", "_previous"];
        if (!isNull _unit && {local _unit}) then {
            private _parent = objectParent _unit;
            private _position = getPosASL _unit;
            private _direction = vectorDir _unit;
            private _velocity = velocity _unit;
            private _late = _previous >= 0 && {_now - _previous > 1.5 * _interval};
            GVAR(captureRows) pushBack [0, netId _unit, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _velocity select 0, _velocity select 1, _velocity select 2, animationState _unit, stance _unit, if (isNull _parent) then {""} else {netId _parent}, [0, 1] select _late];
            private _nextDue = (_due + _interval) max _now;
            _entry set [1, _nextDue];
            _entry set [2, _now];
            private _nextIndex = _entries findIf {(_x select 1) > _nextDue};
            if (_nextIndex < 0) then {_entries pushBack _entry} else {_entries insert [_nextIndex, [_entry]]};
        };
        _read = _read + 1;
    };
} forEach GVAR(captureRings);
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    call FUNC(captureFlush);
    GVAR(captureLastFlush) = _now;
    GVAR(captureProjectiles) = GVAR(captureProjectiles) select {!isNull (_x select 0)};
};
