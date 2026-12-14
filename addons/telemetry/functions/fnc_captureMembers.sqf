#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Client and headless producers whose hello reported open local capture, including those still waiting for a token. The server producer is not included. Server only.

    Parameter(s):
        None

    Return Value:
        Members as [owner, producer id] <ARRAY>

    Example:
        call uksf_telemetry_fnc_captureMembers
*/
private _members = [];
{
    if (_y select 2) then {_members pushBack [_x, _y select 0]};
} forEach GVAR(admitted);
_members
