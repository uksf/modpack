#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Server-observed connection identity of one owner: the owner and the
        join it came from. A replacement connection on a reused owner has a
        different join, so it never matches an older identity.

    Parameter(s):
        0: Owner <NUMBER>

    Return Value:
        [owner, join id], or [] when no user has that owner <ARRAY>

    Example:
        [3] call uksf_lifecycle_fnc_connection
*/
params [["_owner", -1, [0]]];

private _index = allUsers findIf {((getUserInfo _x) param [1, -1]) isEqualTo _owner};
if (_index < 0) exitWith {[]};
[_owner, allUsers select _index]
