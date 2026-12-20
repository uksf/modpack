params ["_run", "_case", "_payload"];
if (isNull player) exitWith {false};
private _uid = getPlayerUID player;
if ((_uid select [0, 2]) isNotEqualTo "HC" || {clientOwner <= 2}) exitWith {false};
["uksf_lifecycle_playWait", [_uid, clientOwner]] call CBA_fnc_serverEvent;
true
