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
        private _finish = ["O_Soldier_F", east, [16, 18, 0]] call _fnc_man;
        private _civilian = ["C_man_1", civilian, [-12, 18, 0]] call _fnc_man;
        private _ram = ["O_Soldier_F", east, [40, 8, 0], false] call _fnc_man;
        _ram disableAI "PATH";
        _ram disableAI "MOVE";

        private _truck = createVehicle ["O_Truck_02_transport_F", _base vectorAdd [24, 40, 0], [], 0, "CAN_COLLIDE"];
        _truck setVariable ["ace_cookoff_enable", false, true];
        private _crewGroup = createGroup [east, true];
        _crewGroup setVariable ["acex_headless_blacklist", true, true];
        private _driver = _crewGroup createUnit ["O_Soldier_F", _base vectorAdd [24, 36, 0], [], 0, "CAN_COLLIDE"];
        private _cargo = _crewGroup createUnit ["O_Soldier_F", _base vectorAdd [26, 36, 0], [], 0, "CAN_COLLIDE"];
        removeAllWeapons _driver;
        removeAllWeapons _cargo;
        _driver disableAI "ALL";
        _cargo disableAI "ALL";
        _driver assignAsDriver _truck;
        _driver moveInDriver _truck;
        _cargo assignAsCargo _truck;
        _cargo moveInCargo _truck;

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

        lc_parityTargets = [_rifle, _launcher, _finish, _civilian, _ram, _truck, _car, _uav, _uavTarget, _driver, _cargo];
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
        lc_parityTargets params ["_rifle", "_launcher", "_finish", "_civilian", "_ram", "_truck", "_car", "_uav", "_uavTarget"];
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
            private _muzzle = if (_launcher) then {_weapon} else {_weapon};
            for "_i" from 1 to _count do {
                if (!alive _target) exitWith {};
                player forceWeaponFire [_muzzle, _mode];
                sleep 1.2;
            };
            lc_parityAim = objNull;
            sleep 1;
        };

        private _primary = primaryWeapon player;
        sleep 2;
        [_rifle, _primary, 2] call _fnc_burst;
        player addMagazine "16Rnd_9x21_Mag";
        player addWeapon "hgun_P07_F";
        [_rifle, "hgun_P07_F", 1] call _fnc_burst;
        lc_parityAimPart = "head";
        [_rifle, _primary, 6] call _fnc_burst;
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
        if (alive _truck) then {[_truck, 1] remoteExec ["setDamage", _truck]};
        sleep 2;
        ["lc_note", ["parityVehicle", str [alive _truck, alive driver _truck, alive (crew _truck param [1, objNull])]]] call CBA_fnc_serverEvent;

        [_primary] call _fnc_arm;
        player moveInDriver _car;
        sleep 1;
        _car engineOn true;
        lc_parityRamTop = 0;
        private _start = (getPosATL _ram) vectorAdd [0, -35, 0.3];
        for "_pass" from 1 to 5 do {
            if (!alive _ram) exitWith {};
            _car setVelocity [0, 0, 0];
            _car setDir 0;
            _car setPosATL _start;
            sleep 1;
            private _until = diag_tickTime + 4;
            private _push = [{
                params ["_args", "_idPFH"];
                _args setVelocityModelSpace [0, 40, 0];
                lc_parityRamTop = lc_parityRamTop max speed _args;
            }, 0, _car] call CBA_fnc_addPerFrameHandler;
            waitUntil {
                sleep 0.1;
                !alive _ram || {diag_tickTime > _until} || {(_car distance2D _start) > 45}
            };
            [_push] call CBA_fnc_removePerFrameHandler;
            _car setVelocity [0, 0, 0];
            sleep 2;
        };
        private _hit = !alive _ram;
        ["lc_note", ["parityRam", str [alive _ram, _hit, lc_parityRamTop]]] call CBA_fnc_serverEvent;
        moveOut player;
        sleep 1;

        [player, 0.35, "body", "bullet"] call ace_medical_fnc_addDamageToUnit;
        sleep 1;
        [player, true, 8, true] call ace_medical_fnc_setUnconscious;
        sleep 2;
        ["ace_medical_Revive", player] call CBA_fnc_localEvent;
        sleep 1;
        [player] call ace_medical_treatment_fnc_fullHealLocal;
        sleep 1;
        ["lc_note", ["parityRevived", str [lifeState player, alive player]]] call CBA_fnc_serverEvent;

        [_finish, _primary, 2] call _fnc_burst;
        [_finish, true, 8, true] remoteExec ["ace_medical_fnc_setUnconscious", _finish];
        sleep 2;
        [_finish, _primary, 4] call _fnc_burst;
        if (alive _finish) then {[_finish, 1] remoteExec ["setDamage", _finish]};
        sleep 1;
        ["lc_note", ["parityFinish", str alive _finish]] call CBA_fnc_serverEvent;

        [_civilian, _primary, 4] call _fnc_burst;
        if (alive _civilian) then {[_civilian, 1] remoteExec ["setDamage", _civilian]};
        sleep 1;
        ["lc_note", ["parityCivilian", str alive _civilian]] call CBA_fnc_serverEvent;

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
        player moveInDriver _car;
        sleep 2;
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
        ["lc_note", ["parityDone", str [getPlayerUID player, lc_parityShots, _feet, _driven, fuel _car]]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_waitUntilAndExecute;
