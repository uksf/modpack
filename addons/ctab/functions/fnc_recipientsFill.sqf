#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Fills a recipient list with cTab's eligible players and keeps the players that were selected before.
        Rebuilds the list only when the eligible players or their names changed, so a periodic call does not reset the scroll position.

    Parameter(s):
        0: Recipient list box <CONTROL>

    Return Value:
        Nothing

    Example:
        [_list] call uksf_ctab_fnc_recipientsFill
*/
params ["_list"];

if (isNull _list) exitWith {};

private _units = playableUnits;
if (_units isEqualTo []) then {
    _units = [cTab_player];
};
private _sides = call cTab_fnc_getPlayerSides;
private _eligible = (_units select {
    side _x in _sides && {isPlayer _x} && {[_x, ctab_core_leaderDevices] call cTab_fnc_checkGear}
}) apply {[str _x, groupId group _x, name _x]};
if (_eligible isEqualTo (_list getVariable [QGVAR(recipients), -1])) exitWith {};
_list setVariable [QGVAR(recipients), _eligible];

private _selected = (lbSelection _list) apply {_list lbData _x};
[_list] call ctab_messaging_fnc_fillRecipientList;
for "_index" from 0 to (lbSize _list - 1) do {
    if ((_list lbData _index) in _selected) then {
        _list lbSetSelected [_index, true];
    };
};
