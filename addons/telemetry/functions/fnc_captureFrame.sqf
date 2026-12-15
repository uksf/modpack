#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and tracked projectile paths, and flush buffered rows every tenth of a second.
        Each ring visits its due share of entries through captureRing. Samples taken this frame share one UTC stamp.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFrame
*/
PROFILE_START(frame)
private _now = diag_tickTime;
PROFILE_START(adopt)
[_now] call FUNC(captureAdopt);
PROFILE_STOP(adopt)
PROFILE_START(stamp)
GVAR(captureFrameStamp) = call FUNC(captureStamp);
PROFILE_STOP(stamp)
private _rings = GVAR(captureRings);
private _deltaTime = diag_deltaTime;
{
    PROFILE_START(ring)
    [_rings, _forEachIndex, _now, _deltaTime, PROFILED(captureEntry)] call PROFILED(captureRing);
    PROFILE_STOP(ring)
} forEach _rings;
private _projectiles = GVAR(captureProjectiles);
private _index = 0;
while {_index < count _projectiles} do {
    private _entry = _projectiles select _index;
    _entry params ["_projectile", "_seq", "_next"];
    if (isNull _projectile) then {
        _projectiles deleteAt _index;
    } else {
        if (_now >= _next) then {
            [32, [_seq] + (getPosASL _projectile)] call FUNC(eventEmit);
            _entry set [2, _now + 0.1];
        };
        _index = _index + 1;
    };
};
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    PROFILE_START(flush)
    call FUNC(captureFlush);
    PROFILE_STOP(flush)
    GVAR(captureLastFlush) = _now;
};
PROFILE_STOP(frame)
