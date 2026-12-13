#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Admits or holds one connection. A decision belongs to the owner that
        sent it. A later owner for the same UID is a new connection and is
        decided again. While the mission is locked the current owner is kicked
        and every other admitted connection is left alone.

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

private _known = GVAR(playOwners) getOrDefault [_uid, -1];
if (_known isNotEqualTo -1 && {_known isNotEqualTo _owner}) then {
    GVAR(playDecided) = GVAR(playDecided) - [_uid];
    GVAR(admittedUids) = GVAR(admittedUids) - [_uid];
    GVAR(playOwners) deleteAt _uid;
    GVAR(playPending) = GVAR(playPending) select {_x#0 isNotEqualTo _uid};
};

if (missionNamespace getVariable [QEGVAR(lifecycle,locked), false]) exitWith {
    GVAR(playOwners) set [_uid, _owner];
    GVAR(playDecided) pushBackUnique _uid;
    GVAR(playPending) = GVAR(playPending) select {_x#0 isNotEqualTo _uid};
    diag_log text format ["[LC] play locked %1 %2", _uid, _owner];
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};

if (_uid in GVAR(playDecided) && {(GVAR(playOwners) getOrDefault [_uid, -1]) isEqualTo _owner}) exitWith {};

if (call EFUNC(lifecycle,canPlay)) exitWith {
    GVAR(playOwners) set [_uid, _owner];
    GVAR(playDecided) pushBackUnique _uid;
    GVAR(admittedUids) pushBackUnique _uid;
    GVAR(playPending) = GVAR(playPending) select {_x#0 isNotEqualTo _uid};
    {
        if (getPlayerUID _x isEqualTo _uid) exitWith {
            _x setVariable [QGVAR(admitted), true, true];
        };
    } forEach allPlayers;
    diag_log text format ["[LC] play admitted %1 %2", _uid, _owner];
    [QGVAR(playAdmit), [_owner], _owner] call CBA_fnc_ownerEvent;
};

private _pendingIndex = GVAR(playPending) findIf {_x#0 isEqualTo _uid};
if (_pendingIndex < 0) then {
    GVAR(playPending) pushBack [_uid, _owner];
} else {
    GVAR(playPending) set [_pendingIndex, [_uid, _owner]];
};

if (GVAR(playWatch) isNotEqualTo -1) exitWith {};
GVAR(playWatch) = [{
    params ["_args", "_idPFH"];
    if (GVAR(playPending) isEqualTo []) exitWith {
        GVAR(playWatch) = -1;
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if !(call EFUNC(lifecycle,canPlay)) exitWith {};
    {
        _x params ["_pendingUid", "_pendingOwner"];
        [_pendingUid, _pendingOwner] call FUNC(decidePlay);
    } forEach +GVAR(playPending);
    GVAR(playPending) = GVAR(playPending) select {!((_x#0) in GVAR(playDecided))};
}, 0.5, []] call CBA_fnc_addPerFrameHandler;
