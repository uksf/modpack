#define PREFIX odt
#define COMPONENT server
#include "\x\cba\addons\main\script_macros_common.hpp"
odt_fnc_log = {
    params ["_event", ["_data", ""]];
    INFO_3("[ODT] %1 %2 %3",_event,diag_tickTime toFixed 3,_data);
};

odt_fnc_hcOwner = {
    private _owner = 0;
    {
        private _info = getUserInfo _x;
        if (_info param [7, false]) exitWith {_owner = _info select 1};
    } forEach allUsers;
    _owner
};

odt_fnc_group = {
    params ["_side", "_type", "_count", "_position", ["_hold", false]];
    private _group = createGroup [_side, true];
    for "_i" from 1 to _count do {
        private _unit = _group createUnit [_type, _position vectorAdd [_i * 3, 0, 0], [], 0, "NONE"];
        if (_hold) then {_unit disableAI "PATH"};
    };
    _group
};

["serverStart", missionNamespace getVariable ["uksf_persistence_loaded", false]] call odt_fnc_log;

[] spawn {
    waitUntil {sleep 0.1; missionNamespace getVariable ["uksf_persistence_loaded", false]};
    private _boxes = count allMissionObjects "Box_NATO_Ammo_F";
    ["worldLoaded", _boxes] call odt_fnc_log;
    if (_boxes < 100) then {
        for "_i" from 0 to (odt_seedBoxes - 1) do {
            private _box = createVehicle ["Box_NATO_Ammo_F", [3300 + (_i mod 50) * 4, 3300 + floor (_i / 50) * 4, 0], [], 0, "CAN_COLLIDE"];
            [_box] call uksf_persistence_fnc_markObjectAsPersistent;
        };
        ["seeded", odt_seedBoxes] call odt_fnc_log;
    };
};

[] spawn {
    private _deadline = diag_tickTime + 300;
    waitUntil {sleep 0.05; call odt_fnc_hcOwner > 0 || {diag_tickTime > _deadline}};
    private _hc = call odt_fnc_hcOwner;
    ["hcSeen", _hc] call odt_fnc_log;

    private _west = [west, "B_Soldier_F", 6, [3500, 2900, 0]] call odt_fnc_group;
    private _east = [east, "O_Soldier_F", 6, [3500, 3150, 0]] call odt_fnc_group;
    private _garrison = [east, "O_Soldier_F", 8, [2700, 3700, 0], true] call odt_fnc_group;
    private _returning = [east, "O_Soldier_F", 3, [2700, 3800, 0], true] call odt_fnc_group;
    private _seat = createVehicle ["O_MRAP_02_F", [2750, 3650, 0], [], 0, "NONE"];
    private _driverGroup = createGroup [east, true];
    private _driver = _driverGroup createUnit ["O_Soldier_F", [2752, 3655, 0], [], 0, "NONE"];
    _driver moveInDriver _seat;
    _driver disableAI "PATH";
    odt_targets = [];
    for "_i" from 0 to 2 do {
        private _target = (createGroup [civilian, true]) createUnit ["C_man_1", [3400 + _i * 2, 2830, 0], [], 0, "NONE"];
        _target disableAI "ALL";
        _target setDir 180;
        odt_targets pushBack _target;
    };
    publicVariable "odt_targets";
    ["unitsCreated", [_west, _east, _garrison, _returning, _driverGroup] apply {[groupId _x, units _x apply {netId _x}]}] call odt_fnc_log;

    if (_hc > 0) then {
        {
            ["groupOwner", [groupId _x, _hc, _x setGroupOwner _hc]] call odt_fnc_log;
        } forEach [_east, _garrison, _returning, _driverGroup];
    };

    sleep 120;
    if (_hc > 0) then {
        ["returningAway", [groupId _returning, _returning setGroupOwner 2]] call odt_fnc_log;
        sleep 20;
        ["returningBack", [groupId _returning, _returning setGroupOwner _hc]] call odt_fnc_log;
        sleep 20;
    };
    {_x setDamage 1} forEach units _returning;
    ["returningKilled", [groupId _returning, units _returning apply {[netId _x, alive _x, owner _x]}]] call odt_fnc_log;
};

[] spawn {
    while {true} do {
        sleep 30;
        private _owners = createHashMap;
        {
            private _owner = owner _x;
            _owners set [_owner, (_owners getOrDefault [_owner, 0]) + 1];
        } forEach allUnits;
        ["owners", _owners toArray false] call odt_fnc_log;
    };
};
