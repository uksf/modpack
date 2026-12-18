#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and tracked projectile paths, and flush buffered rows every tenth of a second.
        A player who appears after the opening scan is enrolled here, so their first loadout is not missed.
        Each ring visits its due share of entries through captureRing. Samples taken this frame share one UTC stamp.
        Tracked projectiles share one due time. An expired projectile is replaced by the last entry, so a cohort of expired entries does not shift the array. A path row is written only when the position, at the four decimals the flush writes, differs from the last written position.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFrame
*/
PROFILE_START(frame)
private _now = diag_tickTime;
PROFILE_START(stamp)
GVAR(captureFrameStamp) = call FUNC(captureStamp);
PROFILE_STOP(stamp)
if (hasInterface && {alive player} && {local player} && {(player getVariable [QGVAR(captureSerial), -1]) < 0}) then {
    [player] call FUNC(captureTrack);
};
private _rings = GVAR(captureRings);
private _deltaTime = diag_deltaTime;
{
    if ((_x select 0) isNotEqualTo []) then {
        PROFILE_START(ring)
        private _sample = PROFILED(captureEntry);
        if (_forEachIndex isEqualTo 4) then {_sample = FUNC(captureAdopt)} else {if (GVAR(measuring)) then {_sample = FUNC(captureEntryCosted)}};
        [_rings, _forEachIndex, _now, _deltaTime, _sample] call PROFILED(captureRing);
        PROFILE_STOP(ring)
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
    PROFILE_START(flush)
    call FUNC(captureFlush);
    PROFILE_STOP(flush)
    GVAR(captureLastFlush) = _now;
};
PROFILE_STOP(frame)
