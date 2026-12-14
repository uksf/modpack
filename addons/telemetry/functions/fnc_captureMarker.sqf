#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Read a marker's eleven-field state. A created marker writes kind 21 with the whole state. An update writes kind 22 for each property that differs from the cached state; an update of an uncached marker only caches it.
    Parameter(s):
        0: Marker name <STRING>
        1: Author net id <STRING> (Optional)
        2: Marker was created <BOOL> (Optional)
    Return Value:
        None
    Example:
        ["marker_0", "", true] call uksf_telemetry_fnc_captureMarker
*/
params ["_name", ["_author", ""], ["_created", false]];
private _size = markerSize _name;
private _position = markerPos _name;
private _state = [markerChannel _name, markerType _name, markerShape _name, markerBrush _name, markerColor _name, markerAlpha _name, markerDir _name, _size, markerText _name, [_position select 0, _position select 1], markerPolyline _name];
private _previous = GVAR(markerCache) getOrDefault [_name, []];
GVAR(markerCache) set [_name, _state];
if (_created) exitWith {
    [21, [_name, _author] + (_state select [0, 7]) + _size + [_state select 8] + (_state select 9) + [_state select 10]] call FUNC(eventEmit);
};
if (_previous isEqualTo []) exitWith {};
private _codes = ["channel", "type", "shape", "brush", "colour", "alpha", "dir", "size", "text", "pos", "polyline"];
{
    if (_x isNotEqualTo (_previous select _forEachIndex)) then {
        private _fields = [_name, _codes select _forEachIndex];
        if (_forEachIndex in [7, 9]) then {_fields append _x} else {_fields pushBack _x};
        [22, _fields] call FUNC(eventEmit);
    };
} forEach _state;
