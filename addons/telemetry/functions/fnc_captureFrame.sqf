#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and tracked projectile paths, and flush buffered rows every tenth of a second.
        Each sampled entry goes back to the end of the ring its sample chose.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFrame
*/
private _now = diag_tickTime;
[_now] call FUNC(captureAdopt);
private _rings = GVAR(captureRings);
{
    _x params ["_entries", "_interval"];
    private _ringIndex = _forEachIndex;
    private _cap = (ceil (1.5 * (count _entries) / _interval * diag_deltaTime)) max 1;
    private _read = 0;
    while {_read < _cap && {_entries isNotEqualTo []} && {_now >= ((_entries select 0) select 1)}} do {
        private _entry = _entries deleteAt 0;
        private _next = [_entry, _now, _interval] call FUNC(captureEntry);
        if (_next >= 0) then {
            if (_next isEqualTo _ringIndex) then {
                _entry set [1, ((_entry select 1) + _interval) max _now];
            } else {
                _entry set [1, _now + ((_rings select _next) select 1)];
            };
            _entry set [2, _now];
            ((_rings select _next) select 0) pushBack _entry;
        };
        _read = _read + 1;
    };
} forEach _rings;
GVAR(captureProjectiles) = GVAR(captureProjectiles) select {!isNull (_x select 0)};
{
    _x params ["_projectile", "_seq", "_next"];
    if (_now >= _next) then {
        [32, [_seq] + (getPosASL _projectile)] call FUNC(eventEmit);
        _x set [2, _now + 0.1];
    };
} forEach GVAR(captureProjectiles);
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    call FUNC(captureFlush);
    GVAR(captureLastFlush) = _now;
};
