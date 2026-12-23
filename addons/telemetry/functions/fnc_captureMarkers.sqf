#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Record global markers on create, on each changed property, and on delete, and record the markers that already exist.
        A delete and a later create of the same name stay separate events.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureMarkers
*/
if (!isServer) exitWith {};
GVAR(markerCache) = createHashMap;
private _created = addMissionEventHandler ["MarkerCreated", {
    COST_START
    params ["_marker", "", ["_owner", objNull]];
    [_marker, if (isNull _owner) then {""} else {netId _owner}, true] call FUNC(captureMarker);
    COST_END("markers")
}];
private _updated = addMissionEventHandler ["MarkerUpdated", {
    COST_START
    params ["_marker"];
    [_marker] call FUNC(captureMarker);
    COST_END("markers")
}];
private _deleted = addMissionEventHandler ["MarkerDeleted", {
    COST_START
    params ["_marker"];
    [23, [_marker]] call FUNC(eventEmit);
    GVAR(markerCache) deleteAt _marker;
    COST_END("markers")
}];
GVAR(markerHandlers) pushBack ["MarkerCreated", _created];
GVAR(markerHandlers) pushBack ["MarkerUpdated", _updated];
GVAR(markerHandlers) pushBack ["MarkerDeleted", _deleted];
{[_x, "", true] call FUNC(captureMarker)} forEach allMapMarkers;
