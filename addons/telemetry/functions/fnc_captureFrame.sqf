#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and tracked projectile paths, and flush buffered rows every tenth of a second.
        Each ring visits its due share of entries through captureRing. Samples taken this frame share one UTC stamp.
        Tracked projectiles share one due time. An expired projectile is replaced by the last entry, so a cohort of expired entries does not shift the array. A path row is written only when the position, at the four decimals the flush writes, differs from the last written position.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFrame
*/
private _now = diag_tickTime;
GVAR(captureFrameStamp) = call FUNC(captureStamp);
private _rings = GVAR(captureRings);
private _deltaTime = diag_deltaTime;
{
    if ((_x select 0) isNotEqualTo []) then {
        private _sample = FUNC(captureEntry);
        if (_forEachIndex isEqualTo 4) then {
            _sample = FUNC(captureAdopt);
        } else {
            if (GVAR(measuring)) then {
                _sample = {
                    if !((_this select 0) param [14, false]) exitWith {_this call FUNC(captureEntry)};
                    COST_START
                    private _next = _this call FUNC(captureEntry);
                    COST_END("objects")
                    _next
                };
            };
        };
        [_rings, _forEachIndex, _now, _deltaTime, _sample] call FUNC(captureRing);
    };
} forEach _rings;
private _projectiles = GVAR(captureProjectiles);
if (_projectiles isNotEqualTo [] && {_now >= GVAR(captureProjectilesDue)}) then {
    COST_START
    GVAR(captureProjectilesDue) = _now + 0.1;
    private _stamp = GVAR(captureFrameStamp);
    private _index = 0;
    while {_index < count _projectiles} do {
        private _entry = _projectiles select _index;
        _entry params ["_projectile", "_seq", "_last"];
        if (isNull _projectile) then {
            private _lastEntry = _projectiles deleteAt ((count _projectiles) - 1);
            if (_index < count _projectiles) then {_projectiles set [_index, _lastEntry]};
        } else {
            private _position = getPosASL _projectile;
            private _written = _position apply {_x toFixed 4};
            if (_written isNotEqualTo _last) then {
                [32, [_seq] + _position, _stamp] call FUNC(eventEmit);
                _entry set [2, _written];
            };
            _index = _index + 1;
        };
    };
    COST_END("paths")
};
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    private _handlers = GVAR(captureProjectileHandlers);
    private _handlerIndex = 0;
    while {_handlerIndex < count _handlers} do {
        if (isNull (_handlers select _handlerIndex)) then {
            private _lastHandler = _handlers deleteAt ((count _handlers) - 1);
            if (_handlerIndex < count _handlers) then {_handlers set [_handlerIndex, _lastHandler]};
        } else {
            _handlerIndex = _handlerIndex + 1;
        };
    };
    call FUNC(captureFlush);
    GVAR(captureLastFlush) = _now;
};
