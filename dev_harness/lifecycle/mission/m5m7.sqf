if (!isNil "m5m7_started") exitWith {};
m5m7_started = true;

if (hasInterface) then {
    ["uksf_collector_alertHint", {
        params ["_message"];
        diag_log format ["[M5M7] client hint event %1 zeus %2", _message, !isNull (getAssignedCuratorLogic player)];
    }] call CBA_fnc_addEventHandler;
    [] spawn {
        for "_sample" from 1 to 300 do {
            diag_log format ["[M5M7] client frame active %1 fps %2 min %3", missionNamespace getVariable ["uksf_collector_captureActive", false], diag_fps, diag_fpsMin];
            sleep 1;
        };
    };
    [] spawn {
        waitUntil {sleep 0.1; !isNull player && {alive player}};
        if (isNull (getAssignedCuratorLogic player)) then {
            private _curator = (createGroup sideLogic) createUnit ["VirtualCurator_F", [0, 0, 0], [], 0, "NONE"];
            player assignCurator _curator;
        };
        private _password = missionNamespace getVariable ["lc_adminPassword", ""];
        if (_password isNotEqualTo "") then {
            serverCommand ("#login " + _password);
        };
        diag_log format ["[M5M7] client staff curator %1 admin %2", !isNull (getAssignedCuratorLogic player), serverCommandAvailable "#shutdown"];
        private _deadline = diag_tickTime + 180;
        waitUntil {sleep 1; missionNamespace getVariable ["uksf_collector_captureActive", false] || {diag_tickTime > _deadline}};
        diag_log format ["[M5M7] client producer %1 active %2", missionNamespace getVariable ["uksf_collector_producerId", 0], missionNamespace getVariable ["uksf_collector_captureActive", false]];
        private _vehicleDeadline = diag_tickTime + 120;
        waitUntil {sleep 0.5; !isNull (missionNamespace getVariable ["m5m7_vehicle", objNull]) || {diag_tickTime > _vehicleDeadline}};
        private _vehicle = missionNamespace getVariable ["m5m7_vehicle", objNull];
        if (!isNull _vehicle) then {
            diag_log format ["[M5M7] client entering %1 local %2", typeOf _vehicle, local _vehicle];
            player moveInCargo _vehicle;
            sleep 2;
            diag_log format ["[M5M7] client in vehicle %1", !isNull objectParent player];
            player action ["MoveToDriver", _vehicle];
            sleep 2;
            diag_log format ["[M5M7] client seat %1", assignedVehicleRole player];
            moveOut player;
            sleep 1;
            diag_log format ["[M5M7] client out %1", isNull objectParent player];
        };
        private _before = netId player;
        forceRespawn player;
        sleep 8;
        diag_log format ["[M5M7] client respawn %1 %2 tracked %3", _before, netId player, player getVariable ["uksf_collector_captureTracked", false]];
        player addMagazine "HandGrenade";
        player selectWeapon "Throw";
        sleep 1;
        player forceWeaponFire ["Throw", "HandGrenadeMuzzle"];
        diag_log "[M5M7] client fired";
    };
};

if (!isServer) exitWith {};

[] spawn {
    while {true} do {
        {
            if (alive _x && {isNull (getAssignedCuratorLogic _x)}) then {
                [_x] call uksf_curator_fnc_curatorAssign;
                diag_log format ["[M5M7] curator assign %1 logic %2 curators %3", name _x, getAssignedCuratorLogic _x, uksf_curator_curatorPlayers];
            };
        } forEach (allPlayers select {!(_x isKindOf "HeadlessClient_F")});
        sleep 1;
    };
};

[] spawn {
    private _admitDeadline = diag_tickTime + 30;
    waitUntil {sleep 1; !isNil "uksf_collector_fnc_admitBegin" || {diag_tickTime > _admitDeadline}};
    if (isNil "uksf_collector_fnc_admitBegin") then {
        diag_log "[M5M7] collector absent";
    } else {
    if (missionNamespace getVariable ["uksf_api_sessionId", ""] isEqualTo "") then {
        missionNamespace setVariable ["uksf_api_sessionId", "m5m7", true];
    };
    if (missionNamespace getVariable ["uksf_collector_captureActive", false]) then {} else {
        call uksf_collector_fnc_admitBegin;
    };
    private _ready = diag_tickTime + 90;
    waitUntil {sleep 1; missionNamespace getVariable ["uksf_collector_captureActive", false] || {diag_tickTime > _ready}};
    diag_log format ["[M5M7] server producer %1 run %2", missionNamespace getVariable ["uksf_collector_producerId", 0], missionNamespace getVariable ["uksf_collector_runId", ""]];

    private _origin = [14620, 16820, 0];
    private _group = createGroup west;
    private _shooter = _group createUnit ["B_Soldier_F", _origin, [], 0, "NONE"];
    private _mate = _group createUnit ["B_Soldier_F", _origin vectorAdd [2, 0, 0], [], 0, "NONE"];
    _shooter allowDamage false;
    _mate allowDamage false;
    private _vehicle = createVehicle ["B_MRAP_01_F", _origin vectorAdd [8, 0, 0], [], 0, "NONE"];
    missionNamespace setVariable ["m5m7_vehicle", _vehicle, true];
    _vehicle allowDamage true;
    _vehicle addEventHandler ["SeatSwitched", {diag_log "[M5M7] engine SeatSwitched"}];
    _vehicle addEventHandler ["Explosion", {diag_log "[M5M7] engine Explosion"}];
    _shooter addEventHandler ["SeatSwitchedMan", {diag_log "[M5M7] engine SeatSwitchedMan"}];
    _shooter moveInDriver _vehicle;
    _mate moveInCargo _vehicle;
    sleep 1;
    moveOut _mate;
    sleep 1;
    diag_log "[M5M7] before seat action";
    _shooter action ["MoveToCargo", _vehicle, 1];
    private _seatDeadline = diag_tickTime + 6;
    waitUntil {sleep 0.5; ((assignedVehicleRole _shooter) param [0, ""]) isEqualTo "cargo" || {diag_tickTime > _seatDeadline}};
    diag_log format ["[M5M7] server seat action %1", assignedVehicleRole _shooter];
    if (((assignedVehicleRole _shooter) param [0, ""]) isNotEqualTo "cargo") then {
        _shooter moveInCargo _vehicle;
        sleep 1;
    };
    diag_log format ["[M5M7] server seat %1", assignedVehicleRole _shooter];
    [_vehicle] spawn {
        params ["_vehicle"];
        private _shell = createVehicle ["Sh_82mm_AMOS", (getPosATL _vehicle) vectorAdd [2, 0, 0.5], [], 0, "NONE"];
        diag_log format ["[M5M7] shell %1 damage %2", typeOf _shell, damage _vehicle];
    };
    sleep 2;
    diag_log format ["[M5M7] vehicle damage %1", damage _vehicle];
    moveOut _shooter;
    sleep 1;
    _shooter addMagazine "HandGrenade";
    _shooter addMagazine "1Rnd_HE_Grenade_shell";
    _shooter addWeapon "arifle_MX_GL_F";
    _shooter selectWeapon "arifle_MX_GL_F";
    sleep 1;
    _shooter forceWeaponFire ["arifle_MX_GL_F", "EGLM"];
    _shooter fire ["arifle_MX_GL_F", "EGLM", "1Rnd_HE_Grenade_shell"];
    _shooter selectWeapon "Throw";
    _shooter forceWeaponFire ["Throw", "HandGrenadeMuzzle"];
    diag_log "[M5M7] server fired";
    private _grenade = createVehicle ["GrenadeHand", (getPosATL _vehicle) vectorAdd [1, 0, 0.2], [], 0, "CAN_COLLIDE"];
    diag_log format ["[M5M7] grenade %1 local %2", typeOf _grenade, local _grenade];
    sleep 8;
    ["ace_vehicle_damage_damageApplied", [_vehicle, "hitengine", 0.4, 0.1, objNull, _shooter]] call CBA_fnc_localEvent;
    ["ace_cardiacArrest", [_shooter, true]] call CBA_fnc_localEvent;
    ["ace_coma", [_shooter, true]] call CBA_fnc_localEvent;
    private _charge = createVehicle ["DemoCharge_Remote_Ammo", getPosATL _shooter, [], 0, "CAN_COLLIDE"];
    ["ace_explosives_place", [_charge, 90, 0, _shooter]] call CBA_fnc_localEvent;
    ["ace_explosives_defuse", [_charge, _shooter]] call CBA_fnc_localEvent;
    private _houses = nearestObjects [_origin, ["House"], 1200];
    if (_houses isNotEqualTo []) then {
        (_houses select 0) setDamage 1;
        diag_log format ["[M5M7] building %1", typeOf (_houses select 0)];
    } else {
        diag_log "[M5M7] building none";
    };
    sleep 2;
    private _hcReady = diag_tickTime + 120;
    waitUntil {sleep 1; count (missionNamespace getVariable ["lc_hcNamesReady", []]) >= 1 || {diag_tickTime > _hcReady}};
    private _owner = 2;
    {
        private _id = owner _x;
        if (_id > 2) then {_owner = _id};
    } forEach ((entities "HeadlessClient_F") select {isPlayer _x});
    diag_log format ["[M5M7] hc owner %1 ready %2", _owner, count (missionNamespace getVariable ["lc_hcNamesReady", []])];
    if (_owner > 2) then {
        private _ownerBefore = groupOwner _group;
        private _accepted = false;
        private _attempts = 0;
        private _give = diag_tickTime + 30;
        while {groupOwner _group == 2 && {diag_tickTime < _give}} do {
            private _result = _group setGroupOwner _owner;
            _accepted = _accepted || {_result};
            _attempts = _attempts + 1;
            diag_log format ["[M5M7] handoff attempt %1 result %2 owner %3", _attempts, _result, groupOwner _group];
            sleep 1;
        };
        diag_log format ["[M5M7] handoff %1 moved %2", groupOwner _group, _accepted];
        diag_log format ["[M5M7] handoff owner %1 from %2 accepted %3 attempts %4", groupOwner _group, _ownerBefore, _accepted, _attempts];
    };
    private _playerDeadline = diag_tickTime + 5;
    waitUntil {
        sleep 1;
        ({alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers > 0) || {diag_tickTime > _playerDeadline}
    };
    diag_log format ["[M5M7] players %1", {alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers];
    };
    sleep 12;
    diag_log "[M5M7] shutdown request";
    if (!isNil "uksf_persistence_fnc_startShutdown") then {
        call uksf_persistence_fnc_startShutdown;
    } else {
        ["uksf_persistence_shutdownStarted"] call CBA_fnc_globalEvent;
        sleep 2;
        serverCommand "#shutdown";
    };
};
