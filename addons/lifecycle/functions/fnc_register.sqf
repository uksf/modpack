#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Registers one participant. A name outside the closed list is refused.
        A second register of the same name is refused. There is no phase,
        handler, or priority argument.

    Parameter(s):
        0: Participant name <STRING>

    Return Value:
        True when this call registered the name <BOOL>

    Example:
        ["persistence"] call uksf_lifecycle_fnc_register
*/
params [["_name", "", [""]]];

if !(_name in GVAR(participants)) exitWith {false};
if (_name in GVAR(registered)) exitWith {false};
GVAR(registered) pushBack _name;
true
