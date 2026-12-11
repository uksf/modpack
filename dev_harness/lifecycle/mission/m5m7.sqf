if (!isNil "m5m7_started") exitWith {};
m5m7_started = true;

if (hasInterface) then {
    [] spawn {
        for "_sample" from 1 to 300 do {
            diag_log format ["[M5M7] client frame active %1 fps %2 min %3", missionNamespace getVariable ["uksf_collector_captureActive", false], diag_fps, diag_fpsMin];
            sleep 1;
        };
    };
    [] spawn {
        waitUntil {sleep 1; !isNull player && {alive player}};
        private _deadline = diag_tickTime + 180;
        waitUntil {sleep 1; missionNamespace getVariable ["uksf_collector_captureActive", false] || {diag_tickTime > _deadline}};
        diag_log format ["[M5M7] client producer %1 active %2", missionNamespace getVariable ["uksf_collector_producerId", 0], missionNamespace getVariable ["uksf_collector_captureActive", false]];
        private _vehicleDeadline = diag_tickTime + 120;
        waitUntil {sleep 0.5; !isNull (missionNamespace getVariable ["m5m7_vehicle", objNull]) || {diag_tickTime > _vehicleDeadline}};
        private _vehicle = missionNamespace getVariable ["m5m7_vehicle", objNull];
        if (!isNull _vehicle) then {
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
        diag_log format ["[M5M7] client respawn %1 %2", _before, netId player];
    };
};

if (!isServer) exitWith {};

[] spawn {
    waitUntil {sleep 1; !isNil "uksf_collector_fnc_admitBegin"};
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
    _shooter moveInDriver _vehicle;
    _mate moveInGunner _vehicle;
    sleep 1;
    _shooter moveInGunner _vehicle;
    _mate moveInDriver _vehicle;
    sleep 1;
    moveOut _shooter;
    sleep 1;
    _shooter addMagazine "HandGrenade";
    _shooter addMagazine "1Rnd_HE_Grenade_shell";
    _shooter addWeapon "arifle_MX_GL_F";
    _shooter selectWeapon "Throw";
    _shooter forceWeaponFire ["Throw", "HandGrenadeMuzzle"];
    _shooter fire ["arifle_MX_GL_F", "EGLM", "1Rnd_HE_Grenade_shell"];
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
    private _ready = diag_tickTime + 120;
    waitUntil {sleep 1; count (missionNamespace getVariable ["lc_hcNamesReady", []]) >= 1 || {diag_tickTime > _ready}};
    private _owner = 2;
    {
        private _id = owner _x;
        if (_id > 2) then {_owner = _id};
    } forEach ((entities "HeadlessClient_F") select {isPlayer _x});
    diag_log format ["[M5M7] hc owner %1 ready %2", _owner, count (missionNamespace getVariable ["lc_hcNamesReady", []])];
    if (_owner > 2) then {
        private _moved = false;
        private _give = diag_tickTime + 30;
        while {groupOwner _group == 2 && {diag_tickTime < _give}} do {
            _moved = _group setGroupOwner _owner;
            sleep 1;
        };
        diag_log format ["[M5M7] handoff %1 moved %2", groupOwner _group, _moved];
    };
    private _playerDeadline = diag_tickTime + 360;
    waitUntil {
        sleep 1;
        ({alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers > 0) || {diag_tickTime > _playerDeadline}
    };
    diag_log format ["[M5M7] players %1", {alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers];
    sleep 300;
    ["uksf_persistence_shutdownStarted"] call CBA_fnc_globalEvent;
    sleep 3;
    ["uksf_api_missionEnding"] call CBA_fnc_globalEvent;
    sleep 8;
    diag_log "[M5M7] DONE";
};
