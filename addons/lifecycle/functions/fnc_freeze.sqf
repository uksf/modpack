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

private _admitted = missionNamespace getVariable [QEGVAR(persistence,admittedUids), []];
private _owners = missionNamespace getVariable [QEGVAR(persistence,playOwners), createHashMap];
GVAR(members) = [];
{
    private _identity = _owners getOrDefault [_x, []];
    if (_identity isNotEqualTo [] && {([_identity#0] call FUNC(connection)) isEqualTo _identity}) then {
        GVAR(members) pushBack [_x, _identity#0, _identity#1];
    };
} forEach _admitted;
GVAR(producers) = call EFUNC(telemetry,captureMembers);
["freeze"] call FUNC(drain);
INFO_2("freeze members %1 producers %2",GVAR(members),GVAR(producers));
