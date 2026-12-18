#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Install or remove the handlers for one optional area and reset its sample baseline. Switching refuelling off writes the open refuel litres. The paths switch clears path samples and leaves hit handlers in place. Switching loadouts off clears each tracked local man's snapshot baseline and removes the player loadout event. Switching loadouts on installs that event and writes one fresh snapshot for every local sampled man, including one whose kit is unchanged. Capture resume passes start, claims those men first, and does not write a second snapshot from this install.
    Parameter(s):
        0: Area <STRING>
        1: Enabled <BOOL>
        2: Capture start or resume <BOOL> (Optional, default false)
    Return Value:
        None
    Example:
        ["markers", true] call uksf_telemetry_fnc_areaHandlers
*/
params ["_area", "_enabled", ["_start", false]];
switch (_area) do {
    case "markers": {
        if (!isServer) exitWith {};
        if (_enabled) exitWith {call FUNC(captureMarkers)};
        {removeMissionEventHandler _x} forEach GVAR(markerHandlers);
        GVAR(markerHandlers) = [];
        GVAR(markerCache) = createHashMap;
    };
    case "buildings": {
        if (!isServer) exitWith {};
        if (!_enabled) exitWith {
            if (GVAR(buildingHandler) >= 0) then {removeMissionEventHandler ["BuildingChanged", GVAR(buildingHandler)]};
            GVAR(buildingHandler) = -1;
        };
        GVAR(buildingHandler) = addMissionEventHandler ["BuildingChanged", {
            COST_START
            params ["_oldObject", "_newObject", "_isRuin"];
            private _position = if (isNull _newObject) then {[0, 0, 0]} else {getPosASL _newObject};
            [24, [netId _oldObject, netId _newObject, typeOf _oldObject, typeOf _newObject, [0, 1] select _isRuin] + _position] call FUNC(eventEmit);
            [typeOf _oldObject, "CfgVehicles"] call FUNC(captureClass);
            [typeOf _newObject, "CfgVehicles"] call FUNC(captureClass);
            COST_END("buildings")
        }];
    };
    case "control": {
        if (!hasInterface) exitWith {};
        GVAR(controlState) = [0, ""];
        GVAR(zeusControlledId) = nil;
        if (!_enabled) exitWith {
            if (GVAR(captureZeusHandler) >= 0) then {["unit", GVAR(captureZeusHandler)] call CBA_fnc_removePlayerEventHandler};
            GVAR(captureZeusHandler) = -1;
        };
        GVAR(captureNextControl) = 0;
        GVAR(captureZeusHandler) = ["unit", {
            params ["_newUnit"];
            if (isNull _newUnit) exitWith {};
            COST_START
            if (_newUnit isEqualTo player) then {
                if (!isNil QGVAR(zeusControlledId)) then {
                    [28, [netId player, GVAR(zeusControlledId), 0]] call FUNC(eventEmit);
                    GVAR(zeusControlledId) = nil;
                };
            } else {
                GVAR(zeusControlledId) = netId _newUnit;
                [28, [netId player, GVAR(zeusControlledId), 1]] call FUNC(eventEmit);
            };
            COST_END("control")
        }, true] call CBA_fnc_addPlayerEventHandler;
    };
    case "logistics";
    case "medical";
    case "explosives": {
        if (_enabled) exitWith {[_area] call FUNC(captureRegisterEvents)};
        if (_area == "logistics") then {[0] call FUNC(captureRefuelEnd)};
        {_x call CBA_fnc_removeEventHandler} forEach (GVAR(optionalHandlers) getOrDefault [_area, []]);
        GVAR(optionalHandlers) deleteAt _area;
    };
    case "paths": {GVAR(captureProjectiles) = []};
    case "doors": {GVAR(doorsGeneration) = GVAR(doorsGeneration) + 1};
    case "objects": {
        if (_enabled) exitWith {{[_x, true] call FUNC(captureTrack)} forEach (entities [["ThingX"], [], false, true])};
        {if (IS_CAPTURE_OBJECT(_y)) then {[_y] call FUNC(captureUnwatch)}} forEach +GVAR(captureWatched);
    };
    case "weather": {GVAR(lastWeather) = []; GVAR(captureNextWeather) = 0};
    case "status": {GVAR(statusGeneration) = GVAR(statusGeneration) + 1};
    case "turrets": {GVAR(turretsGeneration) = GVAR(turretsGeneration) + 1};
    case "loadouts": {
        if (_enabled) then {
            if (hasInterface && {GVAR(loadoutHandler) < 0}) then {
                GVAR(loadoutHandler) = ["loadout", {
                    params ["_unit", "_loadout"];
                    [_unit, _loadout] call FUNC(captureLoadout);
                }] call CBA_fnc_addPlayerEventHandler;
            };
            if (_start) then {
                {[_x] call FUNC(captureLoadout)} forEach allUnits;
            } else {
                {[_x, [], [], true] call FUNC(captureLoadout)} forEach allUnits;
            };
        } else {
            if (GVAR(loadoutHandler) >= 0) then {
                ["loadout", GVAR(loadoutHandler)] call CBA_fnc_removePlayerEventHandler;
                GVAR(loadoutHandler) = -1;
            };
            {
                if (local _x && {(_x getVariable [QGVAR(captureSerial), -1]) >= 0}) then {
                    _x setVariable [QGVAR(loadout), nil];
                };
            } forEach allUnits;
        };
    };
};
