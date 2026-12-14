#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles client disconnect on server. Headless clients are not players
        and store nothing. Before freeze every player is stored. From freeze
        until capture closes only a frozen member's connection is stored, so
        a late connection never replaces a stored record. After capture
        closes nothing is stored.

    Parameter(s):
        0: Unit <OBJECT>
        1: Join id of the departing connection <NUMBER>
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
private _frozen = (missionNamespace getVariable [QEGVAR(lifecycle,members), []]) findIf {(_x#0) isEqualTo _uid && {(_x#2) isEqualTo _id}} >= 0;
if (_phase in ["", "admitStop"] || {_frozen && {!(missionNamespace getVariable [QEGVAR(lifecycle,captureClosed), false])}}) then {
    [_unit, _uid] call FUNC(storePlayerData);
};
