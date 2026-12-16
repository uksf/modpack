#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Stop local capture and synchronously hand off buffered rows.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureStop
*/
if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
if (isServer && {isNil QGVAR(missionEnded)}) then {
    GVAR(missionEnded) = true;
    [20, []] call FUNC(eventEmit);
};
private _zeus = missionNamespace getVariable [QGVAR(captureZeusHandler), -1];
if (_zeus >= 0) then {
    ["unit", _zeus] call CBA_fnc_removePlayerEventHandler;
};
missionNamespace setVariable [QGVAR(captureZeusHandler), -1];
removeMissionEventHandler ["EachFrame", GVAR(captureFrameHandler)];
removeMissionEventHandler ["Ended", GVAR(captureEndedHandler)];
removeMissionEventHandler ["EntityCreated", GVAR(captureCreatedHandler)];
removeMissionEventHandler ["EntityRespawned", GVAR(captureRespawnedHandler)];
{_x call CBA_fnc_removeEventHandler} forEach GVAR(captureEventHandlers);
GVAR(captureEventHandlers) = [];
{removeMissionEventHandler _x} forEach GVAR(captureWorldHandlers);
GVAR(captureWorldHandlers) = [];
{
    private _unit = GVAR(captureWatched) getOrDefault [_x, objNull];
    if (!isNull _unit) then {[_unit] call FUNC(captureUnwatch)};
} forEach (keys GVAR(captureWatched));
call FUNC(captureFlush);
GVAR(captureActive) = false;
GVAR(captureChunks) = [];
GVAR(captureChunk) = [];
GVAR(captureChunkRows) = 0;
GVAR(captureChunkStamp) = [];
GVAR(captureChunkBytes) = 0;
GVAR(captureProjectiles) = [];
GVAR(captureProjectilesDue) = 0;
GVAR(captureAmmoTracked) = createHashMap;
GVAR(captureWatched) = createHashMap;
GVAR(capturePending) = createHashMap;
GVAR(captureRings) = [];
