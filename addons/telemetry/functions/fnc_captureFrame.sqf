#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample due owner-local entities and tracked projectile paths, and flush buffered rows every tenth of a second.
        Each ring visits its due share of entries through captureRing.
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
private _deltaTime = diag_deltaTime;
{
    [_rings, _forEachIndex, _now, _deltaTime, FUNC(captureEntry)] call FUNC(captureRing);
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
