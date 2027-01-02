private _player = allPlayers#0;
private _uid = getPlayerUID _player;
[_player, _uid] call uksf_persistence_fnc_storePlayerData;
private _data = uksf_persistence_dataNamespace getVariable [_uid, []];
_data set [0, [3000, 3000, 0]];
_data set [5, 1];
uksf_persistence_dataNamespace setVariable [_uid, _data];
[uksf_persistence_hashHasRedeployed, _uid, false] call CBA_fnc_hashSet;
count _data > 5
