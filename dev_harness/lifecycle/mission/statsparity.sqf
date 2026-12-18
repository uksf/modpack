call compile preprocessFileLineNumbers "statsparity_guide.sqf";

if (isServer) exitWith {
    addMissionEventHandler ["EntityKilled", {
        params ["_victim", "_killer", "_instigator"];
        ["entityKilled", format ["%1 owner=%2 killer=%3 instigator=%4", typeOf _victim, owner _victim, _killer, _instigator]] call lc_fnc_log;
    }];

    [{!isNil "lc_hcOwner" && {(allPlayers select {!(_x isKindOf "HeadlessClient_F")}) isNotEqualTo []}}, {
        private _player = (allPlayers select {!(_x isKindOf "HeadlessClient_F")})#0;
        private _base = getPosATL _player;
        {deleteVehicle _x} forEach (units group _player select {!isPlayer _x});

        private _fnc_man = {
            params ["_type", "_side", "_offset", ["_freeze", true]];
            private _group = createGroup [_side, true];
            _group setVariable ["acex_headless_blacklist", true, true];
            private _unit = _group createUnit [_type, _base vectorAdd _offset, [], 0, "CAN_COLLIDE"];
            removeAllWeapons _unit;
            if (_freeze) then {_unit disableAI "ALL"};
            _unit allowDamage true;
            _unit setCaptive false;
            _unit
        };

        private _rifle = ["O_Soldier_F", east, [0, 18, 0]] call _fnc_man;
        private _launcher = ["O_Soldier_AR_F", east, [-35, 45, 0]] call _fnc_man;

        private _truck = createVehicle ["O_Truck_02_transport_F", _base vectorAdd [24, 40, 0], [], 0, "CAN_COLLIDE"];
        _truck setVariable ["ace_cookoff_enable", false, true];
        _truck setDamage 0.9;

        private _car = createVehicle ["B_MRAP_01_F", _base vectorAdd [-8, 0, 0], [], 0, "NONE"];
        _car setFuel 1;
        private _uav = createVehicle ["uksf_air_reaper_raf", _base vectorAdd [0, 0, 500], [], 0, "FLY"];
        createVehicleCrew _uav;
        private _uavGroup = group driver _uav;
        _uavGroup setVariable ["acex_headless_blacklist", true, true];
        _uav flyInHeight 500;
        private _wp = _uavGroup addWaypoint [_base vectorAdd [0, 80, 0], 0];
        _wp setWaypointType "LOITER";
        _wp setWaypointLoiterRadius 400;
        private _uavTarget = createVehicle ["O_MBT_02_cannon_F", _base vectorAdd [0, 90, 0], [], 0, "CAN_COLLIDE"];
        _uavTarget setVariable ["ace_cookoff_enable", false, true];
        _uavTarget allowDamage true;

        lc_parityTargets = [_rifle, _launcher, _truck, _car, _uav, _uavTarget];
        lc_parityUav = _uav;
        lc_parityUavTarget = _uavTarget;
        publicVariable "lc_parityTargets";
        publicVariable "lc_parityUav";
        publicVariable "lc_parityUavTarget";
        lc_parityGo = true;
        publicVariable "lc_parityGo";
        ["paritySpawned", str (lc_parityTargets apply {typeOf _x})] call lc_fnc_log;
    }] call CBA_fnc_waitUntilAndExecute;
};

if (!hasInterface) exitWith {};

[{!isNil "lc_parityGo" && {!isNil "lc_parityTargets"} && {alive player}}, {
    lc_parityAim = objNull;
    lc_parityShots = 0;
    player addEventHandler ["Fired", {
        params ["", "", "", "", "", "", "_projectile"];
        lc_parityShots = lc_parityShots + 1;
        if (isNull lc_parityAim) exitWith {};
        [_projectile, lc_parityAim] spawn lc_fnc_parityGuide;
    }];

    [] spawn {
        lc_parityTargets params ["_rifle", "_launcher", "_truck", "_car", "_uav", "_uavTarget"];
        lc_parityUav = _uav;
        lc_parityUavTarget = _uavTarget;
        publicVariable "lc_parityUav";
        publicVariable "lc_parityUavTarget";

        private _fnc_arm = {
            params ["_weapon", "_magazine"];
            if !(_weapon in weapons player) then {
                player addMagazine _magazine;
                player addWeapon _weapon;
            };
            player selectWeapon _weapon;
            sleep 2;
        };
        private _fnc_burst = {
            params ["_target", "_weapon", "_count"];
            lc_parityAim = _target;
            if (currentWeapon player != _weapon) then {
                player selectWeapon _weapon;
                sleep 2;
            };
            private _launcher = _weapon find "launch_" == 0;
            private _mode = if (_launcher) then {"Single"} else {(getArray (configFile >> "CfgWeapons" >> _weapon >> "modes")) param [0, "Single"]};
            for "_i" from 1 to _count do {
                if (!alive _target) exitWith {};
                player forceWeaponFire [_weapon, _mode];
                sleep 1.2;
            };
            lc_parityAim = objNull;
            sleep 1;
        };

        private _primary = primaryWeapon player;
        sleep 2;
        lc_parityAimPart = "head";
        [_rifle, _primary, 8] call _fnc_burst;
        lc_parityAimPart = "spine3";
        ["lc_note", ["parityRifle", str [alive _rifle, lc_parityShots]]] call CBA_fnc_serverEvent;

        private _charge = [player, (getPosATL _launcher) vectorAdd [0.5, 0, 0], 0, "DemoCharge_Remote_Mag", "Command", []] call ace_explosives_fnc_placeExplosive;
        sleep 1;
        [_charge, [player, player]] remoteExec ["setShotParents", 2];
        sleep 0.5;
        [player, -1, [_charge, 0], "ACE_Clacker"] call ace_explosives_fnc_detonateExplosive;
        sleep 3;
        ["lc_note", ["parityCharge", str [alive _launcher, isNull _charge]]] call CBA_fnc_serverEvent;

        ["launch_RPG32_F", "RPG32_F"] call _fnc_arm;

        player addMagazine "RPG32_F";
        [_truck, "launch_RPG32_F", 3] call _fnc_burst;
        sleep 2;
        ["lc_note", ["parityVehicle", str [alive _truck]]] call CBA_fnc_serverEvent;

        player linkItem "B_UavTerminal";
        sleep 1;
        player connectTerminalToUAV _uav;
        player remoteControl _uav;
        if ((crew _uav) isNotEqualTo []) then {player remoteControl (gunner _uav)};
        player action ["SwitchToUAVGunner", _uav];
        private _until = diag_tickTime + 12;
        waitUntil {
            sleep 0.5;
            (UAVControl _uav) find player >= 0 || {diag_tickTime > _until}
        };
        ["lc_parityFire", []] call CBA_fnc_globalEvent;
        sleep 8;
        if (alive _uavTarget) then {
            ["lc_parityFire", []] call CBA_fnc_globalEvent;
            sleep 8;
        };
        ["lc_note", ["parityUav", str [alive _uavTarget, UAVControl [_uav, "gunner"]]]] call CBA_fnc_serverEvent;
        player action ["BackFromUAV", _uav];
        objNull remoteControl _uav;
        if ((crew _uav) isNotEqualTo []) then {objNull remoteControl (gunner _uav)};
        player connectTerminalToUAV objNull;
        sleep 1;

        private _feet = 0;
        for "_i" from 1 to 4 do {
            player setPosATL ((getPosATL player) vectorAdd [20, 0, 0]);
            _feet = _feet + 20;
            sleep 11;
        };
        _car setPosATL ((getPosATL player) vectorAdd [0, 6, 0]);
        sleep 1;
        player moveInDriver _car;
        sleep 12;
        private _driven = 0;
        for "_i" from 1 to 4 do {
            _car setPosATL ((getPosATL _car) vectorAdd [0, 40, 0]);
            _car setFuel ((fuel _car) - 0.05);
            _driven = _driven + 40;
            sleep 11;
        };
        moveOut player;
        sleep 2;
        call uksf_statistics_fnc_clientSync;
        sleep 2;
        ["lc_note", ["parityDone", str [getPlayerUID player, lc_parityShots, _feet, _driven, fuel _car, _primary]]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_waitUntilAndExecute;
