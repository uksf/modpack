#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities, turret aim, vehicle status and projectile paths.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFrame
*/
private _now = diag_tickTime;
{
    _x params ["_entries", "_interval"];
    private _count = count _entries;
    private _cap = (ceil (1.5 * _count / _interval * diag_deltaTime)) max 1;
    private _read = 0;
    while {_read < _cap && {_entries isNotEqualTo []} && {_now >= ((_entries select 0) select 1)}} do {
        private _entry = _entries deleteAt 0;
        _entry params ["_unit", "_due", "_previous"];
        if (!isNull _unit && {local _unit} && {alive _unit}) then {
            private _late = _previous >= 0 && {_now - _previous > 1.5 * _interval};
            private _utc = systemTimeUTC;
            private _stamp = [(_utc select 3) * 3600 + (_utc select 4) * 60 + (_utc select 5), _utc select 6];
            if (_unit isKindOf "CAManBase" && {!isNull objectParent _unit}) then {
                [_entry, _now, _stamp] call FUNC(captureMounted);
            } else {
                [_unit] call FUNC(captureIdentity);
                private _fields = [_unit, [0, 1] select _late] call FUNC(captureFields);
                private _compare = [_fields, _unit isKindOf "CAManBase"] call FUNC(captureCompare);
                [_entry, _fields, _now, _stamp, _compare, 0] call FUNC(captureSample);
                if !(_unit isKindOf "CAManBase") then {
                    [_unit, _now, _stamp] call FUNC(captureTurrets);
                    [_unit, _now] call FUNC(captureStatus);
                };
            };
            private _nextDue = (_due + _interval) max _now;
            _entry set [1, _nextDue];
            _entry set [2, _now];
            private _nextIndex = _entries findIf {(_x select 1) > _nextDue};
            if (_nextIndex < 0) then {_entries pushBack _entry} else {_entries insert [_nextIndex, [_entry]]};
        };
        _read = _read + 1;
    };
} forEach GVAR(captureRings);
private _kept = [];
{
    _x params ["_projectile", "_hitPart", "_explosion", ["_seq", 0], ["_next", 0], ["_track", false]];
    if (!isNull _projectile) then {
        if (_track && {_now >= _next}) then {
            [32, [_seq] + (getPosASL _projectile) + (velocity _projectile)] call FUNC(eventEmit);
            _x set [4, _now + 0.1];
        };
        _kept pushBack _x;
    };
} forEach GVAR(captureProjectiles);
GVAR(captureProjectiles) = _kept;
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    call FUNC(captureFlush);
    GVAR(captureLastFlush) = _now;
};
