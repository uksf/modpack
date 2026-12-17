#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Samples the frozen members. A member is sampled only from the unit of
        its own connection while that connection is still current and only
        while lifecycle answers that it is in play, the rule the disconnect
        path uses; a player who is not a member, a member still on the
        respawn screen, or a replacement connection for a member's UID, is
        not written.

    Parameter(s):
        0: Frozen members [[uid, owner, join id], ...] <ARRAY>

    Return Value:
        None

    Example:
        [_members] call uksf_persistence_fnc_snapshotPlayers
*/
params [["_members", []]];

private _startedAt = diag_tickTime;
private _count = 0;
private _units = createHashMap;
{
    _units set [[owner _x, getPlayerUID _x], _x];
} forEach allPlayers;
{
    _x params ["_uid", "_owner", "_join"];
    private _unit = _units getOrDefault [[_owner, _uid], objNull];
    if (!isNull _unit && {[_unit, _uid] call EFUNC(lifecycle,inPlay)} && {([_owner] call EFUNC(lifecycle,connection)) isEqualTo [_owner, _join]}) then {
        [_unit, _uid] call FUNC(storePlayerData);
        _count = _count + 1;
    };
} forEach _members;
INFO_2("Snapshot of %1 players took %2 ms",_count,round ((diag_tickTime - _startedAt) * 1000));
