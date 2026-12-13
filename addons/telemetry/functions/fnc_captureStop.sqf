#include "\u\uksf\addons\telemetry\script_component.hpp"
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
missionNamespace setVariable [QGVAR(controlSeen), nil];
missionNamespace setVariable [QGVAR(controlState), nil];
removeMissionEventHandler ["EachFrame", GVAR(captureFrameHandler)];
removeMissionEventHandler ["Ended", GVAR(captureEndedHandler)];
removeMissionEventHandler ["EntityCreated", GVAR(captureCreatedHandler)];
removeMissionEventHandler ["EntityRespawned", GVAR(captureRespawnedHandler)];
{_x call CBA_fnc_removeEventHandler} forEach GVAR(captureEventHandlers);
GVAR(captureEventHandlers) = [];
{removeMissionEventHandler _x} forEach GVAR(captureWorldHandlers);
GVAR(captureWorldHandlers) = [];

{
    if (!isNull _x) then {
        [_x] call FUNC(captureUntrack);
        private _handlers = _x getVariable [QGVAR(captureWatchHandlers), []];
        if (count _handlers == 2) then {
            _x removeEventHandler ["Local", _handlers select 0];
            _x removeEventHandler ["Deleted", _handlers select 1];
        };
        _x setVariable [QGVAR(captureWatched), false];
    };
} forEach GVAR(captureWatched);
{
    _x params ["_projectile", "_hitPartHandler", "_explosionHandler"];
    if (!isNull _projectile) then {
        _projectile removeEventHandler ["HitPart", _hitPartHandler];
        _projectile removeEventHandler ["HitExplosion", _explosionHandler];
    };
} forEach GVAR(captureProjectiles);
call FUNC(captureFlush);
GVAR(captureActive) = false;
GVAR(captureProjectiles) = [];
GVAR(captureWatched) = [];
GVAR(captureRings) = [];
