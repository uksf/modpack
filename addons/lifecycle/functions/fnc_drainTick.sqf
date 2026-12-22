#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Releases a frozen player connection by #kick when its owner has no
        waiting producer or the release threshold has elapsed, and only while
        that connection is still current. An HC is never in the frozen player
        list. Drain is settled when upload is not required, or every frozen
        producer has a result and every frozen player connection is gone.

    Parameter(s):
        None

    Return Value:
        true when drain is settled <BOOL>

    Example:
        call uksf_lifecycle_fnc_drainTick
*/

if (isNil QGVAR(drain)) exitWith {false};
if !(GVAR(drain) get "upload") exitWith {true};

private _release = diag_tickTime >= (GVAR(drain) get "releaseAt");
private _released = [];
{
    if (_release || {!((_x#0) in GVAR(waiting))}) then {
        _released pushBack [_x, _y];
    };
} forEach GVAR(unreleased);
{
    _x params ["_identity", "_uid"];
    _identity params ["_owner"];
    GVAR(unreleased) deleteAt _identity;
    if (([_owner] call FUNC(connection)) isEqualTo _identity) then {
        INFO_2("kick %1 %2",_uid,_owner);
        SERVER_COMMAND serverCommand format ["#kick %1", _owner];
    } else {
        GVAR(present) deleteAt _identity;
    };
} forEach _released;

count GVAR(results) isEqualTo count GVAR(producerOwners) && {count GVAR(present) isEqualTo 0}
