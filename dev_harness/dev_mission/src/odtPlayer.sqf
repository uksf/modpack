#define PREFIX odt
#define COMPONENT player
#include "\x\cba\addons\main\script_macros_common.hpp"
odt_fnc_log = {
    params ["_event", ["_data", ""]];
    INFO_3("[ODT] %1 %2 %3",_event,diag_tickTime toFixed 3,_data);
};

odt_fnc_fireAt = {
    params ["_count"];
    private _shots = 0;
    for "_i" from 1 to _count do {
        private _target = (missionNamespace getVariable ["odt_targets", []]) param [(_i mod 3), objNull];
        if (!isNull _target) then {
            player setDir (player getDir _target);
        };
        if (player ammo (currentMuzzle player) == 0) then {
            reload player;
            sleep 4;
        };
        private _before = player ammo (currentMuzzle player);
        player forceWeaponFire [currentMuzzle player, currentWeaponMode player];
        sleep 0.1;
        if (player ammo (currentMuzzle player) < _before) then {_shots = _shots + 1};
        sleep 0.4;
    };
    _shots
};

["playerInit", getPlayerUID player] call odt_fnc_log;
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_persistence_playAdmitted", false]};
["playerAdmitted", clientOwner] call odt_fnc_log;
waitUntil {sleep 0.2; alive player && {!isNull player} && {player getVariable ["odt_ready", true]}};
sleep 3;

private _range = [3400, 2800, 0];
player setPosATL _range;
player selectWeapon primaryWeapon player;
sleep 2;
["fire", ["rifle", [12] call odt_fnc_fireAt]] call odt_fnc_log;

player selectWeapon handgunWeapon player;
sleep 3;
["fire", ["pistol", [6] call odt_fnc_fireAt]] call odt_fnc_log;
player selectWeapon primaryWeapon player;
sleep 3;

private _grenades = {_x == "HandGrenade"} count magazines player;
player forceWeaponFire ["HandGrenadeMuzzle", "HandGrenadeMuzzle"];
sleep 1;
["grenade", [_grenades, {_x == "HandGrenade"} count magazines player]] call odt_fnc_log;
sleep 6;

[player, 0.4, "leftleg", "bullet"] call ace_medical_fnc_addDamageToUnit;
["selfWound", "leftleg"] call odt_fnc_log;
sleep 3;

private _car = nearestObject [[3040, 2970, 0], "B_MRAP_01_F"];
if (!isNull _car) then {
    player moveInDriver _car;
    sleep 1;
    ["seat", [typeOf vehicle player, driver _car == player]] call odt_fnc_log;
    sleep 8;
    moveOut player;
    sleep 2;
    ["seatOut", vehicle player == player] call odt_fnc_log;
};

player setPosATL _range;
while {alive player} do {
    sleep 45;
    ["fire", ["rifle", [5] call odt_fnc_fireAt]] call odt_fnc_log;
};
