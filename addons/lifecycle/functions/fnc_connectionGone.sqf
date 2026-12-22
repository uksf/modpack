#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Drops one gone connection from the frozen player list, only when it
        is a frozen identity.

    Parameter(s):
        0: Connection identity, [owner, join id] <ARRAY>

    Return Value:
        None

    Example:
        [[3, 4]] call uksf_lifecycle_fnc_connectionGone
*/
params ["_identity"];

if (isNil QGVAR(present) || {!(_identity in GVAR(present))}) exitWith {};
GVAR(present) deleteAt _identity;
GVAR(unreleased) deleteAt _identity;
INFO_1("playerGone %1",_identity);
