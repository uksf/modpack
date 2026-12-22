#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one server participant. Each addon registers its own name
        in preInit. A phase waits for every registered name. A repeated
        name is ignored.

    Parameter(s):
        0: Participant name <STRING>

    Return Value:
        None

    Example:
        ["store"] call uksf_lifecycle_fnc_register
*/
params [["_name", "", [""]]];

if (!isServer || {_name isEqualTo ""}) exitWith {};
if (isNil QGVAR(participants)) then {
    GVAR(participants) = [];
};
GVAR(participants) pushBackUnique _name;
