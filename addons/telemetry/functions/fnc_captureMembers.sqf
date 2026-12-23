#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        The server producer, as owner 2, while server capture runs, and the client and headless producers whose hello reported open local capture, including those still waiting for a token. Server only.

    Parameter(s):
        None

    Return Value:
        Members as [owner, producer id] <ARRAY>

    Example:
        call uksf_telemetry_fnc_captureMembers
*/
private _members = [[], [[2, 1]]] select GVAR(captureActive);
{
    if (_y select 2) then {_members pushBack [_x, _y select 0]};
} forEach GVAR(admitted);
_members
