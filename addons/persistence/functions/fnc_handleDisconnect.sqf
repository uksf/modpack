#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles client disconnect on server. Headless clients are not players
        and store nothing. A unit that never entered play, such as the unit a
        player holds on the respawn screen before admission, stores nothing,
        so it never replaces that player's stored record; in a mission that
        does not respawn on start every admitted unit is in play. A player
        whose UID was never admitted, such as a connection refused after a
        terminal request, stores nothing. After capture closes nothing is
        stored. A disconnect that stores logs its UID.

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

if (_uid in GVAR(admittedUids) && {[_unit] call FUNC(inPlay)} && {!(missionNamespace getVariable [QEGVAR(lifecycle,captureClosed), false])}) then {
    [_unit, _uid] call FUNC(storePlayerData);
    INFO_1("disconnect stored %1",_uid);
};
