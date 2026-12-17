#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Stop local capture and synchronously hand off buffered rows. A cost sample in progress ends without a report.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureStop
*/
if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
GVAR(measuring) = false;
GVAR(costSample) = GVAR(costSample) + 1;
if (isServer && {isNil QGVAR(missionEnded)}) then {
    GVAR(missionEnded) = true;
    [20, []] call FUNC(eventEmit);
};
{[_x, false] call FUNC(areaHandlers)} forEach GVAR(areas);
removeMissionEventHandler ["EachFrame", GVAR(captureFrameHandler)];
removeMissionEventHandler ["EntityCreated", GVAR(captureCreatedHandler)];
removeMissionEventHandler ["EntityRespawned", GVAR(captureRespawnedHandler)];
{_x call CBA_fnc_removeEventHandler} forEach GVAR(captureEventHandlers);
GVAR(captureEventHandlers) = [];
{removeMissionEventHandler _x} forEach GVAR(captureEndHandlers);
GVAR(captureEndHandlers) = [];
{
    private _unit = GVAR(captureWatched) getOrDefault [_x, objNull];
    if (!isNull _unit) then {[_unit] call FUNC(captureUnwatch)};
} forEach (keys GVAR(captureWatched));
call FUNC(captureFlush);
GVAR(captureActive) = false;
GVAR(captureProjectiles) = [];
GVAR(captureProjectilesDue) = 0;
GVAR(captureAmmoTracked) = createHashMap;
GVAR(captureWatched) = createHashMap;
GVAR(capturePending) = createHashMap;
GVAR(captureRings) = [];
