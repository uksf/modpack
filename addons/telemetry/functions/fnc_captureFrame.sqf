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
GVAR(captureProjectiles) = GVAR(captureProjectiles) select {!isNull (_x select 0)};
{
    _x params ["_projectile", "_seq", "_next"];
    if (_now >= _next) then {
        [32, [_seq] + (getPosASL _projectile)] call FUNC(eventEmit);
        _x set [2, _now + 0.1];
    };
} forEach GVAR(captureProjectiles);
if (_now - GVAR(captureLastFlush) >= 0.1) then {
    PROFILE_START(flush)
    call FUNC(captureFlush);
    PROFILE_STOP(flush)
    GVAR(captureLastFlush) = _now;
};
PROFILE_STOP(frame)
