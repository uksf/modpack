#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Clears the admission of one departed connection. Only the entries of
        that connection identity are cleared, so a stale disconnect never
        removes the admission of a replacement connection for the same UID.
        The admission is cleared on the next frame, so the disconnect
        snapshot decision of the same disconnect still sees it.

    Parameter(s):
        PlayerDisconnected arguments; 1: UID <STRING>, 4: owner <NUMBER>,
        5: join id <STRING>

    Return Value:
        None

    Example:
        addMissionEventHandler ["PlayerDisconnected", {_this call uksf_persistence_fnc_leavePlay}]
*/
params ["", "_uid", "", "", "_owner", "_join"];

[{
    params ["_uid", "_identity"];
    if ((GVAR(playOwners) getOrDefault [_uid, []]) isEqualTo _identity) then {
        GVAR(playDecided) = GVAR(playDecided) - [_uid];
        GVAR(admittedUids) = GVAR(admittedUids) - [_uid];
        GVAR(playOwners) deleteAt _uid;
    };
}, [_uid, [_owner, _join]]] call CBA_fnc_execNextFrame;
