#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sets the path of one route leg.
        The leg is a straight line at once. With roads on, Arma's path finder then replaces it with a road path for a car, in parts because Arma returns only the first part of a long path.

    Parameter(s):
        0: Leg index, the leg from waypoint index to waypoint index + 1 <NUMBER>

    Return Value:
        Nothing

    Example:
        [0] call uksf_ctab_fnc_routeRequestLeg
*/
params ["_index"];

private _from = GVAR(routeWaypoints) select _index;
private _to = GVAR(routeWaypoints) select (_index + 1);
GVAR(routeLegs) set [_index, [_from, _to]];
call FUNC(routeRefresh);

if (!GVAR(routeRoads)) exitWith {};

[_index, _from, _to, [], 1] call FUNC(routeRequestPart);
