#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Admits or holds one connection. The server observes the connection
        identity [owner, join id] of the owner that sent the request and
        refuses a request whose UID is not that connection's UID. A decision
        belongs to that identity. A later identity for the same UID is a new
        connection and is decided again. While the mission is locked the
        current connection is kicked and every other admitted connection is
        left alone.

    Parameter(s):
        0: Player UID <STRING>
        1: Connection owner <NUMBER>

    Return Value:
        None

    Example:
        ["76561198000000000", 3] call uksf_persistence_fnc_decidePlay
*/
params ["_uid", "_owner"];

if (!isServer) exitWith {};
if (_uid isEqualTo "") exitWith {};
private _identity = [_owner] call EFUNC(lifecycle,connection);
if (_identity isEqualTo [] || {((getUserInfo (_identity#1)) param [2, ""]) isNotEqualTo _uid}) exitWith {};

private _known = GVAR(playOwners) getOrDefault [_uid, []];
if (_known isNotEqualTo [] && {_known isNotEqualTo _identity}) then {
    GVAR(playDecided) = GVAR(playDecided) - [_uid];
    GVAR(admittedUids) = GVAR(admittedUids) - [_uid];
    GVAR(playOwners) deleteAt _uid;
};
GVAR(playPending) = GVAR(playPending) select {_x#0 isNotEqualTo _uid};

if (missionNamespace getVariable [QEGVAR(lifecycle,locked), false]) exitWith {
    GVAR(playOwners) set [_uid, _identity];
    GVAR(playDecided) pushBackUnique _uid;
    diag_log text format ["[LC] play locked %1 %2", _uid, _identity];
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};

if (_uid in GVAR(playDecided)) exitWith {};

if (call EFUNC(lifecycle,canPlay)) exitWith {
    GVAR(playOwners) set [_uid, _identity];
    GVAR(playDecided) pushBackUnique _uid;
    GVAR(admittedUids) pushBackUnique _uid;
    {
        if (owner _x isEqualTo _owner && {getPlayerUID _x isEqualTo _uid}) exitWith {
            _x setVariable [QGVAR(admitted), true, true];
        };
    } forEach allPlayers;
    diag_log text format ["[LC] play admitted %1 %2", _uid, _identity];
    [QGVAR(playAdmit), [_owner], _owner] call CBA_fnc_ownerEvent;
};

GVAR(playPending) pushBack [_uid, _identity];

if (GVAR(playWatch) isNotEqualTo -1) exitWith {};
GVAR(playWatch) = [{
    params ["_args", "_idPFH"];
    if (GVAR(playPending) isEqualTo []) exitWith {
        GVAR(playWatch) = -1;
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if !(call EFUNC(lifecycle,canPlay)) exitWith {};
    {
        _x params ["_pendingUid", "_pendingIdentity"];
        [_pendingUid, _pendingIdentity#0] call FUNC(decidePlay);
    } forEach +GVAR(playPending);
}, 0.5, []] call CBA_fnc_addPerFrameHandler;
