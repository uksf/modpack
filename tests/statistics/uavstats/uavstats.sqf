lc_fnc_report = {
    params ["_event", ["_data", ""]];
    private _role = if (isServer) then {"server"} else {["hc", "client"] select hasInterface};
    private _text = format ["%1 %2", _role, _data];
    if (isServer) then {[_event, _text] call lc_fnc_log} else {["lc_note", [_event, _text]] call CBA_fnc_serverEvent};
};

lc_fnc_uavState = {
    private _uav = missionNamespace getVariable ["lc_uav", objNull];
    if (isNull _uav) exitWith {"no uav"};
    format ["local=%1 turretLocal0=%2 gunner=%3 localGunner=%4 isPlayerGunner=%5 uavGunner=%6 uavDriver=%7 acePlayer=%8 buffer=%9 owner=%10",
        local _uav, _uav turretLocal [0], gunner _uav, local gunner _uav, isPlayer gunner _uav,
        UAVControl [_uav, "gunner"], UAVControl [_uav, "driver"], missionNamespace getVariable ["ACE_player", objNull],
        count (missionNamespace getVariable ["uksf_statistics_eventBuffer", []]), owner _uav];
};

{
    private _event = _x;
    [_event, {
        params ["_unit", "_weapon", "", "", "_ammo", "", "_projectile"];
        if (_unit isNotEqualTo (missionNamespace getVariable ["lc_uav", objNull])) exitWith {};
        private _credited = [_unit, _weapon] call uksf_statistics_fnc_creditedShooter;
        ["uavFiredEvent", format ["%1 weapon=%2 credited=%3 %4", _thisArgs select 0, _weapon, _credited, call lc_fnc_uavState]] call lc_fnc_report;
    }, [_event]] call CBA_fnc_addEventHandlerArgs;
} forEach ["ace_firedPlayerVehicle", "ace_firedPlayerVehicleNonLocal", "ace_firedNonPlayerVehicle"];

lc_fnc_uavArm = {
    params ["_uav"];
    _uav addEventHandler ["Fired", {
        params ["_uav", "_weapon", "", "", "", "", "_projectile"];
        ["uavFired", format ["weapon=%1 projLocal=%2 %3", _weapon, local _projectile, call lc_fnc_uavState]] call lc_fnc_report;
        [{
            params ["_projectile", "_buffer"];
            ["uavBufferAfter", format ["before=%1 %2", _buffer, call lc_fnc_uavState]] call lc_fnc_report;
        }, [_projectile, count (missionNamespace getVariable ["uksf_statistics_eventBuffer", []])], 1] call CBA_fnc_waitAndExecute;
        if (!local _projectile) exitWith {};
        private _target = missionNamespace getVariable ["lc_uavTarget", objNull];
        if (isNull _target) exitWith {};
        private _aim = (getPosASL _target) vectorAdd [0, 0, 1.5];
        private _dir = vectorNormalized (_aim vectorDiff getPosASL _projectile);
        _projectile setPosASL (_aim vectorDiff (_dir vectorMultiply 40));
        _projectile setVectorDir _dir;
        _projectile setVelocity (_dir vectorMultiply 300);
    }];
};

["lc_uavFire", {
    private _uav = lc_uav;
    if !(_uav turretLocal [0]) exitWith {["uavFireSkip", call lc_fnc_uavState] call lc_fnc_report};
    private _weapon = ((_uav weaponsTurret [0]) select {"hellfire" in toLower _x}) param [0, ""];
    private _fired = _uav fireAtTarget [lc_uavTarget, _weapon];
    ["uavFireAttempt", format ["weapon=%1 fired=%2 turretWeapons=%3 %4", _weapon, _fired, _uav weaponsTurret [0], call lc_fnc_uavState]] call lc_fnc_report;
}] call CBA_fnc_addEventHandler;

[{!isNil "lc_uav"}, {[lc_uav] call lc_fnc_uavArm}] call CBA_fnc_waitUntilAndExecute;

if (isServer) exitWith {
    addMissionEventHandler ["EntityKilled", {
        params ["_victim", "_killer", "_instigator"];
        ["entityKilled", format ["%1 owner=%2 killer=%3 instigator=%4", typeOf _victim, owner _victim, _killer, _instigator]] call lc_fnc_log;
    }];
    [{!isNil "lc_hcOwner" && {(allPlayers select {!(_x isKindOf "HeadlessClient_F")}) isNotEqualTo []}}, {
        private _player = (allPlayers select {!(_x isKindOf "HeadlessClient_F")})#0;
        private _base = getPosATL _player;
        private _fnc_tank = {
            params ["_offset"];
            private _tank = createVehicle ["O_MBT_02_cannon_F", _base vectorAdd _offset, [], 0, "CAN_COLLIDE"];
            _tank setVariable ["ace_cookoff_enable", false, true];
            _tank
        };
        lc_uavTanks = [[[-150, 700, 0]] call _fnc_tank, [[150, 700, 0]] call _fnc_tank];
        publicVariable "lc_uavTanks";
        private _uav = createVehicle ["uksf_air_reaper_raf", _base vectorAdd [0, 0, 900], [], 0, "FLY"];
        createVehicleCrew _uav;
        private _group = group driver _uav;
        _group setVariable ["acex_headless_blacklist", true, true];
        _uav flyInHeight 900;
        private _wp = _group addWaypoint [_base vectorAdd [0, 700, 0], 0];
        _wp setWaypointType "LOITER";
        _wp setWaypointLoiterRadius 1500;
        lc_uav = _uav;
        publicVariable "lc_uav";
        ["uavSpawned", call lc_fnc_uavState] call lc_fnc_report;
        ["lc_uavPhase", {
            params ["_phase"];
            lc_uavTarget = lc_uavTanks select (["server", "hc"] find _phase);
            publicVariable "lc_uavTarget";
            if (_phase == "hc") then {
                private _accepted = (group driver lc_uav) setGroupOwner lc_hcOwner;
                ["uavTransfer", format ["accepted=%1 hc=%2", _accepted, lc_hcOwner]] call lc_fnc_log;
            };
            [{
                ["uavPhaseReady", format ["%1 crewOwner=%2 %3", _this, groupOwner group driver lc_uav, call lc_fnc_uavState]] call lc_fnc_log;
                lc_uavPhaseReady = _this;
                publicVariable "lc_uavPhaseReady";
            }, _phase, 5] call CBA_fnc_waitAndExecute;
        }] call CBA_fnc_addEventHandler;
        lc_uavGo = true;
        publicVariable "lc_uavGo";
    }] call CBA_fnc_waitUntilAndExecute;
};

if (!hasInterface) exitWith {};

[{!isNil "lc_uavGo" && {alive player}}, {
    [] spawn {
        player linkItem "B_UavTerminal";
        sleep 15;
        {
            private _phase = _x;
            lc_uavPhaseReady = nil;
            ["lc_uavPhase", [_phase]] call CBA_fnc_serverEvent;
            waitUntil {sleep 0.5; !isNil "lc_uavPhaseReady"};
            player connectTerminalToUAV lc_uav;
            sleep 1;
            player action ["SwitchToUAVGunner", lc_uav];
            sleep 6;
            ["uavControlled", format ["%1 %2", _phase, call lc_fnc_uavState]] call lc_fnc_report;
            ["lc_uavFire", []] call CBA_fnc_globalEvent;
            sleep 15;
            ["uavPhaseDone", format ["%1 targetAlive=%2 %3", _phase, alive lc_uavTarget, call lc_fnc_uavState]] call lc_fnc_report;
            player action ["BackFromUAV", lc_uav];
            sleep 2;
            player connectTerminalToUAV objNull;
            sleep 2;
        } forEach ["server", "hc"];
        call uksf_statistics_fnc_clientSync;
        sleep 3;
        ["lc_note", ["uavDone", str [getPlayerUID player, count (missionNamespace getVariable ["uksf_statistics_eventBuffer", []])]]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_waitUntilAndExecute;
