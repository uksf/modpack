#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles client disconnect on server. Headless clients are not players
        and store nothing.

    Parameter(s):
        0: Unit <OBJECT>
        1: Id <NUMBER>
        2: UID <STRING>
        3: Name <STRING>

    Return Value:
        None

    Example:
        [_unit, _id, _uid, _name] call uksf_persistence_fnc_handleDisconnect
*/
params ["_unit", "_id", "_uid", "_name"];

TRACE_4("HandleDisconnect",_unit,_id,_uid,_name);

if (_unit isKindOf "HeadlessClient_F") exitWith {};

[GVAR(hashHasRedeployed), _uid, false] call CBA_fnc_hashSet;
[GVAR(hashFirstRespawn), _uid, true] call CBA_fnc_hashSet;
[GVAR(hashBodies), _uid, _unit] call CBA_fnc_hashSet;

private _phase = missionNamespace getVariable [QEGVAR(lifecycle,phase), ""];
private _captureClosed = missionNamespace getVariable [QEGVAR(lifecycle,captureClosed), false];
if (!_captureClosed && {!(_phase in ["drain", "shutdown"])}) then {
    [_unit, _uid] call FUNC(storePlayerData);
};
if (_phase in ["freeze", "capture", "drain", "shutdown"]) then {
    [QEGVAR(lifecycle,playerGone), [_uid]] call CBA_fnc_serverEvent;
};
private _admittedOwner = GVAR(playOwners) getOrDefault [_uid, -1];
if (_admittedOwner isEqualTo _id || {_admittedOwner isEqualTo owner _unit}) then {
    GVAR(playDecided) = GVAR(playDecided) - [_uid];
    GVAR(admittedUids) = GVAR(admittedUids) - [_uid];
    GVAR(playOwners) deleteAt _uid;
};
GVAR(playPending) = GVAR(playPending) select {_x#0 isNotEqualTo _uid};
