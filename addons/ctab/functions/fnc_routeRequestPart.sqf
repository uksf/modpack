#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Asks Arma's path finder for the next part of a road route leg, from the end of the parts found so far to the leg's end waypoint.
        Arma returns only the first part of a long path. While a part ends more than ROUTE_PATH_GAP metres from the waypoint, the next part is requested, up to ROUTE_PATH_PARTS parts. The leg keeps a straight line from the last part to the waypoint.
        A part that arrives after the route has changed is ignored.

    Parameter(s):
        0: Leg index <NUMBER>
        1: Leg start waypoint <ARRAY>
        2: Leg end waypoint <ARRAY>
        3: Path positions found so far <ARRAY>
        4: Number of this part, from 1 <NUMBER>

    Return Value:
        Nothing

    Example:
        [0, _from, _to, [], 1] call uksf_ctab_fnc_routeRequestPart
*/
params ["_index", "_from", "_to", "_found", "_part"];

private _start = _found param [count _found - 1, _from];
private _agent = calculatePath ["car", "safe", [_start select 0, _start select 1, 0], [_to select 0, _to select 1, 0]];
_agent setVariable [QGVAR(routeRequest), _this];
_agent addEventHandler ["PathCalculated", {
    params ["_agent", "_path"];
    (_agent getVariable [QGVAR(routeRequest), []]) params [["_index", -1], "_from", "_to", "_found", "_part"];
    _agent setVariable [QGVAR(routeRequest), nil];
    if (_index < 0) exitWith {};

    private _leg = GVAR(routeLegs) param [_index, []];
    if (!GVAR(routeRoads) || {_leg isNotEqualTo ([_from] + _found + [_to])} || {count _path < 2}) exitWith {};

    _found = _found + _path;
    GVAR(routeLegs) set [_index, [_from] + _found + [_to]];
    call FUNC(routeRefresh);

    private _end = _path select -1;
    if (_end distance2D _to > ROUTE_PATH_GAP && {_part < ROUTE_PATH_PARTS} && {(_path select 0) distance2D _end > ROUTE_PATH_GAP}) then {
        [_index, _from, _to, _found, _part + 1] call FUNC(routeRequestPart);
    };
}];
