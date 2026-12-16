call compile preprocessFileLineNumbers "ownertruth.sqf";
lc_ownerFps = [];
lc_ownerTruthRows = [];
lc_ownerFpsLast = -1;
lc_ownerWindow = "off1";
[] spawn {
    while {!(missionNamespace getVariable ["lc_ownerDone", false])} do {
        {_x allowDamage false} forEach ((allUnits + vehicles) select {local _x && {!isPlayer _x} && {isDamageAllowed _x}});
        sleep 0.5;
    };
};
private _role = if (isServer) then {"server"} else {if (hasInterface) then {"client"} else {"hc"}};
waitUntil {sleep 1; isServer || {!isNull player}};
private _slot = if (isServer) then {"server"} else {vehicleVarName player};
if (_slot == "") then {_slot = profileName};
if (isServer) then {
    waitUntil {sleep 1; count (missionNamespace getVariable ["lc_hcNamesReady", []]) >= lc_headlessClients};
    if (missionNamespace getVariable ["lc_player", false]) then {
        waitUntil {sleep 1; {alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers > 0};
    };
    if (lc_ownerCapture select 7) then {
        call compile preprocessFileLineNumbers "ownerplayer.sqf";
    } else {
    private _owners = [2];
    {_owners pushBackUnique owner _x} forEach ((entities "HeadlessClient_F") select {isPlayer _x});
    private _objects = [];
    private _groups = [];
    private _vehicleOwners = [];
    private _truth = [];
    {
        private _first = count _objects;
        private _owner = _x;
        private _base = [15360 + _forEachIndex * 80, 15860, 0];
        for "_g" from 0 to ((lc_ownerCapture select 2) - 1) do {
            private _group = createGroup west;
            _group setVariable ["acex_headless_blacklist", true, true];
            private _pos = _base vectorAdd [1000 * sin (_g * 360 / (lc_ownerCapture select 2)), 1000 * cos (_g * 360 / (lc_ownerCapture select 2)), 0];
            for "_i" from 1 to (lc_ownerCapture select 1) do {
                private _unit = _group createUnit ["B_Soldier_F", _pos, [], 5, "NONE"];
                _unit allowDamage false;
                _objects pushBack _unit;
            };
            private _wp = _group addWaypoint [_pos vectorAdd [150, 150, 0], 0];
            _wp setWaypointType "MOVE";
            _wp = _group addWaypoint [_pos, 0];
            _wp setWaypointType "CYCLE";
            _groups pushBack [_group, _owner];
            if (_owner != 2) then {_group setGroupOwner _owner};
        };
        for "_v" from 1 to (lc_ownerCapture select 3) do {
            private _group = createGroup west;
            _group setVariable ["acex_headless_blacklist", true, true];
            private _pos = _base vectorAdd [_v * 25, 0, 0];
            private _car = createVehicle ["B_MRAP_01_F", _pos, [], 0, "NONE"];
            private _driver = _group createUnit ["B_Soldier_F", _pos, [], 0, "NONE"];
            _car allowDamage false;
            _driver allowDamage false;
            _driver moveInDriver _car;
            _objects append [_car, _driver];
            _vehicleOwners pushBack [_car, _owner];
            private _wp = _group addWaypoint [_base vectorAdd [500, 500, 0], 0];
            _wp setWaypointType "MOVE";
            _wp = _group addWaypoint [_pos, 0];
            _wp setWaypointType "CYCLE";
            _groups pushBack [_group, _owner];
            if (_owner != 2) then {_group setGroupOwner _owner};
        };
        if (lc_ownerCapture select 6) then {
            _truth append ([_owner, _base, _first, _objects, _groups, _vehicleOwners] call lc_fnc_ownerTruthSpawn);
        };
    } forEach _owners;
    missionNamespace setVariable ["lc_ownerTruth", _truth, true];
    {_objects pushBackUnique _x} forEach (allPlayers select {!(_x isKindOf "HeadlessClient_F")});
    missionNamespace setVariable ["lc_ownerObjects", _objects, true];
    if (lc_ownerCapture param [10, false]) then {
        {
            if (_x isKindOf "LandVehicle" && {_objects find _x < 0}) then {
                deleteVehicle _x;
            };
        } forEach vehicles;
    };
    private _settleDeadline = diag_tickTime + 120;
    waitUntil {sleep 1; diag_tickTime >= _settleDeadline || {{_x params ["_group", "_owner"]; groupOwner _group != _owner} count _groups == 0}};
    private _unsettledGroups = _groups select {_x params ["_group", "_owner"]; groupOwner _group != _owner};
    if (_unsettledGroups isNotEqualTo []) then {
        diag_log text format ["[LCOWNER] SETTLE_TIMEOUT %1", _unsettledGroups apply {_x params ["_group", "_owner"]; [_owner, groupOwner _group, count units _group]}];
    };
    {_x params ["_vehicle", "_owner"]; if (owner _vehicle != _owner) then {_vehicle setOwner _owner}} forEach _vehicleOwners;
    sleep (lc_ownerCapture select 4);
    { _x params ["_vehicle", "_owner"]; diag_log text format ["[LCOWNER] OWNER %1 expected=%2 actual=%3", netId _vehicle, _owner, owner _vehicle] } forEach _vehicleOwners;
    missionNamespace setVariable ["lc_ownerStart", true, true];
    };
};
waitUntil {sleep 0.1; missionNamespace getVariable ["lc_ownerStart", false]};
waitUntil {sleep 0.1; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
lc_ownerCaptureArgs = [uksf_telemetry_runId, uksf_telemetry_producerId, uksf_telemetry_role];
diag_log text format ["[LCOWNER] CAPTURE %1 %2 %3 %4", _role, _slot, uksf_telemetry_runId, uksf_telemetry_producerId];
{diag_log text format ["[LCOWNER] LOCAL %1", str [netId _x, typeOf _x, !isNull objectParent _x]]} forEach ((missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x});
lc_ownerDuration = lc_ownerCapture select 0;
lc_ownerRole = _role;
lc_ownerSlot = _slot;
lc_ownerStage = 0;
lc_ownerPairs = lc_ownerCapture select 5;
lc_ownerStages = if (lc_ownerCapture param [8, false]) then {13} else {if (lc_ownerPairs > 0) then {lc_ownerPairs * 2} else {3}};
lc_ownerTruthLocal = (missionNamespace getVariable ["lc_ownerTruth", []]) select {local (_x select 1)};
if (hasInterface && {lc_ownerCapture select 7}) then {lc_ownerTruthLocal pushBack ["player", player]};
lc_fnc_ownerWindow = {
    params ["_now"];
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    if (lc_ownerStage mod 2 == 1) then {
        private _result = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
        if (_result isNotEqualTo "ok") then {diag_log text format ["[LCOWNER] RESTART %1", _result]};
    } else {
        call uksf_telemetry_fnc_captureStop;
    };
    diag_log text format ["[LCOWNER] WINDOW %1 %2 %3 %4 %5", lc_ownerRole, lc_ownerSlot, lc_ownerStage, _now, _stamp];
};
if (lc_ownerCapture param [8, false]) then {call compile preprocessFileLineNumbers "ownermodes.sqf"};
if (lc_ownerCapture param [9, false]) then {call compile preprocessFileLineNumbers "ownerprofile.sqf"};
if (lc_ownerCapture param [10, false]) then {call compile preprocessFileLineNumbers "costcompare.sqf"};
lc_ownerDone = false;
if (hasInterface && {lc_ownerCapture select 7}) then {call compile preprocessFileLineNumbers "ownerinput.sqf"};
lc_ownerWindowStart = diag_tickTime;
isNil {[lc_ownerWindowStart] call lc_fnc_ownerWindow};
lc_ownerHandler = addMissionEventHandler ["EachFrame", {
    private _now = diag_tickTime;
    private _turn = _now - lc_ownerWindowStart >= lc_ownerDuration;
    if (!isNil "lc_costFrames") then {
        if (_turn) then {lc_costFrameSkip = 2};
        if (lc_costFrameSkip > 0) then {
            lc_costFrameSkip = lc_costFrameSkip - 1;
        } else {
            lc_costFrameMs = lc_costFrameMs + (diag_deltaTime * 1000);
            lc_costFrameN = lc_costFrameN + 1;
        };
    };
    if (_turn) then {
        lc_ownerStage = lc_ownerStage + 1;
        lc_ownerWindowStart = _now;
        if (lc_ownerStage < lc_ownerStages) then {
            lc_ownerWindow = if (lc_ownerCapture param [8, false]) then {
                if (lc_ownerStage mod 2 == 0) then {"off"} else {["event", "sampler", "on"] select ((floor (lc_ownerStage / 2)) mod 3)}
            } else {
                if (lc_ownerPairs > 0) then {if (lc_ownerStage mod 2 == 0) then {format ["off%1", 1 + floor (lc_ownerStage / 2)]} else {format ["on%1", 1 + floor (lc_ownerStage / 2)]}} else {["off1", "on", "off2"] select lc_ownerStage}
            };
        };
        [_now] call lc_fnc_ownerWindow;
    };
    if (lc_ownerStage == lc_ownerStages) exitWith {
        removeMissionEventHandler ["EachFrame", lc_ownerHandler];
        lc_ownerDone = true;
    };
    private _stamp = call uksf_telemetry_fnc_captureStamp;
    {
        _x params ["_kind", "_unit"];
        lc_ownerTruthRows pushBack [_stamp, _kind, netId _unit, (getPosASL _unit) apply {_x toFixed 4}, velocity _unit, vectorDir _unit, animationState _unit, lc_ownerStage, if (lc_ownerCapture select 7) then {_unit distance2D (missionNamespace getVariable ["lc_ownerPlayer", _unit])} else {-1}];
    } forEach lc_ownerTruthLocal;
    if ((lc_ownerPairs > 0 && {isNil "lc_costFrames"}) || {lc_ownerCapture param [8, false]} || {_now - lc_ownerFpsLast >= 1}) then {
        lc_ownerFpsLast = _now;
        lc_ownerFps pushBack [lc_ownerWindow, diag_fps, diag_fpsMin, diag_frameNo, diag_deltaTime * 1000];
    };
}];
waitUntil {sleep 0.1; lc_ownerDone};
private _resumed = lc_ownerCaptureArgs call uksf_telemetry_fnc_captureStart;
diag_log text format ["[LCOWNER] RESUMED %1 %2 %3", _role, _slot, _resumed];
if (lc_ownerCapture param [9, false]) then {call lc_fnc_ownerProfileReport};
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
{diag_log text format ["[LCOWNER] FPS %1", str _x]} forEach lc_ownerFps;
diag_log text format ["[LCOWNER] END %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 truth", _role, _slot, count lc_ownerTruthRows];
{diag_log text format ["[LCOWNER] TRUTH %1", str _x]} forEach lc_ownerTruthRows;
diag_log text format ["[LCOWNER] END %1 %2 %3 truth", _role, _slot, count lc_ownerTruthRows];
