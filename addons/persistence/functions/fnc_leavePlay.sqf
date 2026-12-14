#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Clears the admission of one departed connection. Only the entries of
        that connection identity are cleared, so a stale disconnect never
        removes the admission or pending request of a replacement connection
        for the same UID.

    Parameter(s):
        PlayerDisconnected arguments; 1: UID <STRING>, 4: owner <NUMBER>,
        5: join id <STRING>

    Return Value:
        None

    Example:
        addMissionEventHandler ["PlayerDisconnected", {_this call uksf_persistence_fnc_leavePlay}]
*/
params ["", "_uid", "", "", "_owner", "_join"];

private _identity = [_owner, _join];
if ((GVAR(playOwners) getOrDefault [_uid, []]) isEqualTo _identity) then {
    GVAR(playDecided) = GVAR(playDecided) - [_uid];
    GVAR(admittedUids) = GVAR(admittedUids) - [_uid];
    GVAR(playOwners) deleteAt _uid;
};
GVAR(playPending) = GVAR(playPending) select {(_x#1) isNotEqualTo _identity};
