#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Record global markers on create, on each changed property, and on delete.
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
GVAR(markerRecord) = {
    params ["_name", "_author", "_channel"];
    private _size = markerSize _name;
    private _pos = markerPos _name;
    private _state = [_channel, markerType _name, markerShape _name, markerBrush _name, markerColor _name, markerAlpha _name, markerDir _name, _size, markerText _name, [_pos select 0, _pos select 1], markerPolyline _name];
    GVAR(markerCache) set [_name, _state];
    [21, [_name, _author, _channel, _state select 1, _state select 2, _state select 3, _state select 4, _state select 5, _state select 6, _size select 0, _size select 1, _state select 8, _pos select 0, _pos select 1, _state select 10]] call FUNC(eventEmit);
};
GVAR(markerDiff) = {
    params ["_name"];
    private _size = markerSize _name;
    private _pos = markerPos _name;
    private _state = [markerChannel _name, markerType _name, markerShape _name, markerBrush _name, markerColor _name, markerAlpha _name, markerDir _name, _size, markerText _name, [_pos select 0, _pos select 1], markerPolyline _name];
    private _previous = GVAR(markerCache) getOrDefault [_name, []];
    private _codes = ["channel", "type", "shape", "brush", "colour", "alpha", "dir", "size", "text", "pos", "polyline"];
    if (_previous isEqualTo []) then {GVAR(markerCache) set [_name, _state]} else {
        {
            if (_x isNotEqualTo (_previous select _forEachIndex)) then {
                private _fields = [_name, _codes select _forEachIndex];
                if (_forEachIndex isEqualTo 7) then {_fields append _x};
                if (_forEachIndex isEqualTo 9) then {_fields append _x};
                if (_forEachIndex isEqualTo 10) then {_fields pushBack _x};
                if (_forEachIndex < 7 || {_forEachIndex isEqualTo 8}) then {_fields pushBack _x};
                [22, _fields] call FUNC(eventEmit);
            };
        } forEach _state;
        GVAR(markerCache) set [_name, _state];
    };
};
private _created = addMissionEventHandler ["MarkerCreated", {
    params ["_marker", "_channel", ["_owner", objNull]];
    private _author = if (isNull _owner) then {""} else {netId _owner};
    [_marker, _author, _channel] call GVAR(markerRecord);
}];
private _updated = addMissionEventHandler ["MarkerUpdated", {
    params ["_marker"];
    [_marker] call GVAR(markerDiff);
}];
private _deleted = addMissionEventHandler ["MarkerDeleted", {
    params ["_marker"];
    [23, [_marker]] call FUNC(eventEmit);
    GVAR(markerCache) deleteAt _marker;
}];
GVAR(captureWorldHandlers) pushBack ["MarkerCreated", _created];
GVAR(captureWorldHandlers) pushBack ["MarkerUpdated", _updated];
GVAR(captureWorldHandlers) pushBack ["MarkerDeleted", _deleted];
{ if !(_x in GVAR(markerCache)) then {[_x, "", markerChannel _x] call GVAR(markerRecord)} } forEach allMapMarkers;
