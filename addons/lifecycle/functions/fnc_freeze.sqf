#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Freezes the members and producers once. A member is an admitted player
        whose admitted connection is still the current connection of its
        owner. Producers come from the telemetry capture membership. The
        drain indexes both from here.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_lifecycle_fnc_freeze
*/

GVAR(members) = [];
{
    _y params ["_identity", "_admitted"];
    if (_admitted && {([_identity#0] call FUNC(connection)) isEqualTo _identity}) then {
        GVAR(members) pushBack [_x, _identity#0, _identity#1];
    };
} forEach GVAR(admissions);
GVAR(producers) = call EFUNC(telemetry,captureMembers);
["freeze"] call FUNC(drain);
INFO_2("freeze members %1 producers %2",GVAR(members),GVAR(producers));
