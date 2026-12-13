#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Captures the frozen roster. A player who is not in that list is
        not written, including one who joins after the roster is taken.

    Parameter(s):
        0: Frozen members [[uid, owner, role], ...] <ARRAY>

    Return Value:
        None

    Example:
        [_members] call uksf_persistence_fnc_snapshotPlayers
*/
params [["_members", []]];

private _startedAt = diag_tickTime;
private _count = 0;
{
    _x params ["_uid", "", "_role"];
    if (_role isEqualTo "player") then {
        private _unit = objNull;
        {
            if (getPlayerUID _x isEqualTo _uid) exitWith {
                _unit = _x;
            };
        } forEach allPlayers;
        if (!isNull _unit) then {
            [_unit, _uid] call FUNC(storePlayerData);
            _count = _count + 1;
        };
    };
} forEach _members;
INFO_2("Snapshot of %1 players took %2 ms",_count,round ((diag_tickTime - _startedAt) * 1000));
