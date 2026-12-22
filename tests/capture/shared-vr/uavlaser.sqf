lc_fnc_laserReport = {
    params ["_event", ["_data", ""]];
    private _role = if (isServer) then {"server"} else {["hc", "client"] select hasInterface};
    private _text = format ["%1 %2", _role, _data];
    if (isServer) then {[_event, _text] call lc_fnc_log} else {["lc_note", [_event, _text]] call CBA_fnc_serverEvent};
};

lc_laserEvents = 0;
lc_fnc_laserState = {
    private _uav = missionNamespace getVariable ["lc_uav", objNull];
    if (isNull _uav) exitWith {"no uav"};
    private _provided = call (missionNamespace getVariable ["uksf_zeus_fnc_uavLasers", {[]}]);
    format ["local=%1 turretLocal0=%2 laserTarget=%3 laserEvents=%4 active=%5 provided=%6 uavGunner=%7",
        local _uav, _uav turretLocal [0], !isNull laserTarget _uav, lc_laserEvents,
        count (missionNamespace getVariable ["uksf_zeus_activeUavLasers", []]), count _provided, UAVControl [_uav, "gunner"]];
};

[{!isNil "lc_uav"}, {
    lc_uav addEventHandler ["LaserTargetChanged", {lc_laserEvents = lc_laserEvents + 1}];
}] call CBA_fnc_waitUntilAndExecute;

["lc_laserSet", {
    params ["_on"];
    private _uav = lc_uav;
    if !(_uav turretLocal [0]) exitWith {};
    if (_on isEqualTo !isNull laserTarget _uav) exitWith {};
    _uav lockCameraTo [lc_uavTarget, [0], false];
    private _weapon = ((_uav weaponsTurret [0]) select {"laser" in toLower _x}) param [0, ""];
    [{
        params ["_uav", "_weapon"];
        private _fired = _uav fireAtTarget [lc_uavTarget, _weapon];
        ["laserOnAttempt", format ["weapon=%1 fired=%2 %3", _weapon, _fired, call lc_fnc_laserState]] call lc_fnc_laserReport;
    }, [_uav, _weapon], 3] call CBA_fnc_waitAndExecute;
}] call CBA_fnc_addEventHandler;

["lc_laserProbe", {
    params ["_tag"];
    ["laserState", format ["%1 %2", _tag, call lc_fnc_laserState]] call lc_fnc_laserReport;
}] call CBA_fnc_addEventHandler;

if (isServer) exitWith {
    [{!isNil "lc_hcOwner" && {(allPlayers select {!(_x isKindOf "HeadlessClient_F")}) isNotEqualTo []}}, {
        private _player = (allPlayers select {!(_x isKindOf "HeadlessClient_F")})#0;
        private _base = getPosATL _player;
        lc_uavTarget = createVehicle ["O_MBT_02_cannon_F", _base vectorAdd [0, 700, 0], [], 0, "CAN_COLLIDE"];
        publicVariable "lc_uavTarget";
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
        ["lc_uavPhase", {
            params ["_phase"];
            if (_phase == "hc") then {(group driver lc_uav) setGroupOwner lc_hcOwner};
            [{
                ["laserPhaseReady", format ["%1 crewOwner=%2", _this, groupOwner group driver lc_uav]] call lc_fnc_log;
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
            ["lc_laserProbe", [format ["%1-before", _phase]]] call CBA_fnc_globalEvent;
            ["lc_laserSet", [true]] call CBA_fnc_globalEvent;
            sleep 10;
            ["lc_laserProbe", [format ["%1-on", _phase]]] call CBA_fnc_globalEvent;
            sleep 2;
            ["lc_laserSet", [false]] call CBA_fnc_globalEvent;
            sleep 6;
            ["lc_laserProbe", [format ["%1-off", _phase]]] call CBA_fnc_globalEvent;
            sleep 2;
            player action ["BackFromUAV", lc_uav];
            sleep 2;
            player connectTerminalToUAV objNull;
            sleep 2;
        } forEach ["server", "hc"];
        ["lc_note", ["laserDone", "client"]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_waitUntilAndExecute;
