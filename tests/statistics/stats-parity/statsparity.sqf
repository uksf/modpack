call compile preprocessFileLineNumbers "actions\statsparity_guide.sqf";

if (isServer) exitWith {
    addMissionEventHandler ["EntityKilled", {
        params ["_victim", "_killer", "_instigator"];
        ["entityKilled", format ["%1 owner=%2 killer=%3 instigator=%4", typeOf _victim, owner _victim, _killer, _instigator]] call lc_fnc_log;
    }];

    [{!isNil "lc_hcOwner" && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]} && {(allPlayers select {!(_x isKindOf "HeadlessClient_F")}) isNotEqualTo []}}, {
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

        private _launcher = ["O_Soldier_AR_F", east, [-35, 45, 0]] call _fnc_man;

        private _truck = createVehicle ["O_Truck_02_transport_F", _base vectorAdd [24, 40, 0], [], 0, "CAN_COLLIDE"];
        _truck setVariable ["ace_cookoff_enable", false, true];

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
        private _uavTarget = createVehicle ["O_MRAP_02_F", _base vectorAdd [0, 90, 0], [], 0, "CAN_COLLIDE"];
        _uavTarget setVariable ["ace_cookoff_enable", false, true];
        _uavTarget allowDamage true;
        _uavTarget setDamage 0.8;
        private _uavTargetDriver = ["O_Soldier_F", east, [6, 90, 0]] call _fnc_man;
        _uavTargetDriver moveInDriver _uavTarget;

        lc_parityTargets = [_launcher, _truck, _car, _uav, _uavTarget];
        lc_parityUav = _uav;
        lc_parityUavTarget = _uavTarget;
        publicVariable "lc_parityTargets";
        publicVariable "lc_parityUav";
        publicVariable "lc_parityUavTarget";
        lc_parityGo = true;
        publicVariable "lc_parityGo";
        ["paritySpawned", str [lc_parityTargets apply {typeOf _x}, _base]] call lc_fnc_log;
    }] call CBA_fnc_waitUntilAndExecute;
};

if (!hasInterface) exitWith {};

[{!isNil "lc_parityGo" && {!isNil "lc_parityTargets"} && {alive player} && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]}}, {
    lc_parityShots = 0;
    player addEventHandler ["Fired", {lc_parityShots = lc_parityShots + 1}];

    [] spawn {
        lc_parityTargets params ["_launcher", "_truck", "_car", "_uav", "_uavTarget"];
        lc_parityUav = _uav;
        lc_parityUavTarget = _uavTarget;
        publicVariable "lc_parityUav";
        publicVariable "lc_parityUavTarget";
        sleep 2;

        private _fnc_charge = {
            params ["_target", "_magazine"];
            private _charge = [player, (getPosATL _target) vectorAdd [0.5, 0, 0], 0, _magazine, "Command", []] call ace_explosives_fnc_placeExplosive;
            sleep 1;
            [_charge, [player, player]] remoteExec ["setShotParents", 2];
            sleep 0.5;
            [player, -1, [_charge, 0], "ACE_Clacker"] call ace_explosives_fnc_detonateExplosive;
            sleep 3;
        };
        [_launcher, "DemoCharge_Remote_Mag"] call _fnc_charge;
        ["lc_note", ["parityCharge", str [alive _launcher, getPosATL player]]] call CBA_fnc_serverEvent;
        [_truck, "SatchelCharge_Remote_Mag"] call _fnc_charge;
        ["lc_note", ["parityVehicle", str [alive _truck, getPosATL player]]] call CBA_fnc_serverEvent;

        sleep 30;
        private _home = getPosATL player;
        ["lc_note", ["parityUavBefore", str [_home, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;
        player enableSimulation false;
        player linkItem "B_UavTerminal";
        sleep 1;
        player connectTerminalToUAV _uav;
        if ((crew _uav) isNotEqualTo []) then {player remoteControl (gunner _uav)};
        player action ["SwitchToUAVGunner", _uav];
        private _until = diag_tickTime + 12;
        waitUntil {
            sleep 0.5;
            (UAVControl _uav) find player >= 0 || {diag_tickTime > _until}
        };
        for "_i" from 1 to 3 do {
            if (!alive _uavTarget) exitWith {};
            ["lc_parityFire", []] call CBA_fnc_globalEvent;
            sleep 10;
        };
        ["lc_note", ["parityUav", str [alive _uavTarget, UAVControl [_uav, "gunner"], getPosATL player, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;
        player action ["BackFromUAV", _uav];
        if ((crew _uav) isNotEqualTo []) then {objNull remoteControl (gunner _uav)};
        objNull remoteControl _uav;
        player connectTerminalToUAV objNull;
        player setPosATL _home;
        player setVelocity [0, 0, 0];
        player enableSimulation true;
        ["lc_note", ["parityRelease", str [getPosATL player, _home, vehicle player, assignedVehicleRole player, UAVControl _uav]]] call CBA_fnc_serverEvent;
        sleep 1;
        if ((getPosATL player) distance _home > 2) then {
            player setPosATL _home;
            player setVelocity [0, 0, 0];
        };
        ["lc_note", ["parityReturn", str [getPosATL player, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;

        private _feet = 0;
        for "_i" from 1 to 4 do {
            player setPosATL (_home vectorAdd [20 * _i, 0, 0]);
            _feet = _feet + 20;
            sleep 11;
        };
        ["lc_note", ["parityBoard", str [getPosATL player, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;
        _car setPosATL (_home vectorAdd [80, 6, 0]);
        sleep 1;
        player moveInDriver _car;
        ["lc_note", ["parityBoarded", str [getPosATL player, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;
        sleep 12;
        private _driven = 0;
        for "_i" from 1 to 4 do {
            _car setPosATL ((getPosATL _car) vectorAdd [0, 40, 0]);
            _car setFuel ((fuel _car) - 0.05);
            _driven = _driven + 40;
            sleep 11;
        };
        moveOut player;
        ["lc_note", ["parityDismount", str [getPosATL player, vehicle player, assignedVehicleRole player]]] call CBA_fnc_serverEvent;
        sleep 2;
        ["lc_note", ["parityDone", str [getPlayerUID player, lc_parityShots, _feet, _driven, fuel _car]]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_waitUntilAndExecute;
