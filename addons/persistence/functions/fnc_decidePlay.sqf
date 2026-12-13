#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        One admission decision for a player waiting on the respawn screen.
        Play opens only when uksf_lifecycle_fnc_canPlay is true. A locked
        mission never admits; the player is kicked and stays on the screen.

    Parameter(s):
        0: UID <STRING>
        1: Owner <NUMBER>

    Return Value:
        None

    Example:
        ["uid", 3] call uksf_persistence_fnc_decidePlay
*/
params ["_uid", "_owner"];

if (!isServer) exitWith {};
if (_uid isEqualTo "") exitWith {};

if (missionNamespace getVariable [QEGVAR(lifecycle,locked), false]) exitWith {
    GVAR(playDecided) pushBackUnique _uid;
    diag_log text format ["[LC] play locked %1", _uid];
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};
if (_uid in GVAR(playDecided)) exitWith {};

if (call EFUNC(lifecycle,canPlay)) exitWith {
    GVAR(playDecided) pushBack _uid;
    GVAR(admittedUids) pushBackUnique _uid;
    {
        if (getPlayerUID _x isEqualTo _uid) exitWith {
            _x setVariable [QGVAR(admitted), true, true];
        };
    } forEach allPlayers;
    diag_log text format ["[LC] play admitted %1", _uid];
    [QGVAR(playAdmit), [], _owner] call CBA_fnc_ownerEvent;
};

if (GVAR(playPending) findIf {_x#0 isEqualTo _uid} < 0) then {
    GVAR(playPending) pushBack [_uid, _owner];
};
if (GVAR(playWatch) isNotEqualTo -1) exitWith {};
GVAR(playWatch) = [{
    params ["_args", "_idPFH"];
    if (GVAR(playPending) isEqualTo []) exitWith {
        GVAR(playWatch) = -1;
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    {
        _x params ["_pendingUid", "_pendingOwner"];
        [_pendingUid, _pendingOwner] call FUNC(decidePlay);
    } forEach +GVAR(playPending);
    GVAR(playPending) = GVAR(playPending) select {!((_x#0) in GVAR(playDecided))};
}, 0.5, []] call CBA_fnc_addPerFrameHandler;
