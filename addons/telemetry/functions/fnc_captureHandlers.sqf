#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Install or remove every capture handler and sampler on this producer while the writer stays open.
        Install registers the core events and entity handlers. A created entity that already carries capture state is a respawn copy of the old unit, which the respawn handler enrols. Install also claims every local entity with kind 12, applies the current optional area snapshot and starts the frame sampler.
        Remove takes off the optional area handlers, the frame sampler, the entity, core and projectile hit handlers, unwatches every watched entity and empties the sampler rings and projectile paths.
    Parameter(s):
        0: Install <BOOL>
    Return Value:
        None
    Example:
        [true] call uksf_telemetry_fnc_captureHandlers
*/
params ["_install"];
if (_install) exitWith {
    [] call FUNC(captureRegisterEvents);
    GVAR(captureCreatedHandler) = addMissionEventHandler ["EntityCreated", {
        params ["_unit"];
        if !(_unit getVariable [QGVAR(captureWatched), false]) then {[_unit] call FUNC(captureTrack)};
    }];
    GVAR(captureRespawnedHandler) = addMissionEventHandler ["EntityRespawned", {call FUNC(captureRespawn)}];
    {[_x, true] call FUNC(captureTrack)} forEach (allUnits + vehicles + entities [["ThingX"], [], false, true]);
    GVAR(markerHandlers) = [];
    GVAR(buildingHandler) = -1;
    GVAR(captureZeusHandler) = -1;
    GVAR(optionalHandlers) = createHashMap;
    [GVAR(disabledAreas), GVAR(areasRevision), true] call FUNC(applyAreas);
    GVAR(captureFrameHandler) = addMissionEventHandler ["EachFrame", {
        COST_START
        call FUNC(captureFrame);
        call FUNC(captureWorld);
        COST_END("frame")
    }];
};
{[_x, false] call FUNC(areaHandlers)} forEach GVAR(areas);
removeMissionEventHandler ["EachFrame", GVAR(captureFrameHandler)];
removeMissionEventHandler ["EntityCreated", GVAR(captureCreatedHandler)];
removeMissionEventHandler ["EntityRespawned", GVAR(captureRespawnedHandler)];
{_x call CBA_fnc_removeEventHandler} forEach GVAR(captureEventHandlers);
GVAR(captureEventHandlers) = [];
{
    private _unit = GVAR(captureWatched) getOrDefault [_x, objNull];
    if (!isNull _unit) then {[_unit] call FUNC(captureUnwatch)};
} forEach (keys GVAR(captureWatched));
{
    if (!isNull _x) then {
        private _ids = _x getVariable [QGVAR(projectileHandlers), []];
        if (count _ids == 3) then {
            _x removeEventHandler ["HitPart", _ids select 0];
            _x removeEventHandler ["HitExplosion", _ids select 1];
            _x removeEventHandler ["SubmunitionCreated", _ids select 2];
        };
        _x setVariable [QGVAR(projectileHandlers), nil];
    };
} forEach GVAR(captureProjectileHandlers);
GVAR(captureProjectileHandlers) = [];
GVAR(captureProjectiles) = [];
GVAR(captureProjectilesDue) = 0;
GVAR(captureAmmoTracked) = createHashMap;
GVAR(captureWatched) = createHashMap;
GVAR(capturePending) = createHashMap;
GVAR(captureRings) = [[[], 0.05], [[], 0.2], [[], 1], [[], 0.4], [[], 1]];
