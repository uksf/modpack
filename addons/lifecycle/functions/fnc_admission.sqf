#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        The one play admission record, keyed by UID with the connection
        identity [owner, join id] it was decided for and whether that
        identity was admitted. Decide answers the client play request. The
        server observes the identity of the owner that sent the request and
        ignores a request whose UID is not that connection's UID. A decision
        belongs to that identity; a later identity for the same UID is a new
        connection and is decided again. While no terminal request has
        started a new connection is admitted and its client is told to
        respawn. Once a terminal request has started a new connection is
        refused and kicked, and while the mission is locked the current
        connection is kicked; every other admitted connection is left alone.
        Leave clears the record of one departed connection on the next frame,
        only when it still holds that identity, so the disconnect store of the
        same disconnect still sees it and a stale disconnect never clears a
        replacement connection.

    Parameter(s):
        0: Mode, "decide" or "leave" <STRING>
        1: Decide [UID, owner], leave PlayerDisconnected arguments <ARRAY>

    Return Value:
        None

    Example:
        ["decide", ["76561198000000000", 3]] call uksf_lifecycle_fnc_admission
*/
params ["_mode", ["_args", []]];

if (_mode isEqualTo "leave") exitWith {
    _args params ["", "_uid", "", "", "_owner", "_join"];
    [{
        params ["_uid", "_identity"];
        if (((GVAR(admissions) getOrDefault [_uid, []]) param [0, []]) isEqualTo _identity) then {
            GVAR(admissions) deleteAt _uid;
        };
    }, [_uid, [_owner, _join]]] call CBA_fnc_execNextFrame;
};

_args params ["_uid", "_owner"];
if (_uid isEqualTo "") exitWith {};
private _identity = [_owner] call FUNC(connection);
if (_identity isEqualTo [] || {((getUserInfo (_identity#1)) param [2, ""]) isNotEqualTo _uid}) exitWith {};

private _decision = GVAR(admissions) getOrDefault [_uid, []];
if (_decision isNotEqualTo [] && {(_decision#0) isNotEqualTo _identity}) then {
    _decision = [];
};

if (GVAR(locked)) exitWith {
    GVAR(admissions) set [_uid, [_identity, _decision param [1, false]]];
    INFO_2("play locked %1 %2",_uid,_identity);
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};

if (_decision isNotEqualTo []) exitWith {};
if (GVAR(phase) isNotEqualTo "") exitWith {
    GVAR(admissions) set [_uid, [_identity, false]];
    INFO_3("play refused %1 %2 %3",_uid,_identity,GVAR(phase));
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};

GVAR(admissions) set [_uid, [_identity, true]];
INFO_2("play admitted %1 %2",_uid,_identity);
[QGVAR(playAdmit), [_owner], _owner] call CBA_fnc_ownerEvent;
