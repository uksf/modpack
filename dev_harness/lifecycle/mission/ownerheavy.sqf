lc_ownerRows = [];
lc_ownerFps = [];
lc_ownerTimes = [];
lc_ownerNext = 0;
lc_ownerFpsLast = -1;
lc_ownerWindow = "off1";
private _role = if (isServer) then {"server"} else {if (hasInterface) then {"client"} else {"hc"}};
waitUntil {sleep 1; isServer || {!isNull player}};
private _slot = if (isServer) then {"server"} else {vehicleVarName player};
if (_slot == "") then {_slot = profileName};
if (isServer) then {
    waitUntil {sleep 1; count (missionNamespace getVariable ["lc_hcNamesReady", []]) >= lc_headlessClients};
    if (missionNamespace getVariable ["lc_player", false]) then {
        waitUntil {sleep 1; {alive _x && {!(_x isKindOf "HeadlessClient_F")}} count allPlayers > 0};
    };
    private _owners = [2];
    {_owners pushBackUnique owner _x} forEach ((entities "HeadlessClient_F") select {isPlayer _x});
    private _objects = [];
    private _groups = [];
    {
        private _owner = _x;
        private _base = [15360 + _forEachIndex * 80, 15860, 0];
        for "_g" from 0 to ((lc_ownerCapture select 4) - 1) do {
            private _group = createGroup west;
            _group setVariable ["acex_headless_blacklist", true, true];
            private _pos = _base vectorAdd [1000 * sin (_g * 360 / (lc_ownerCapture select 4)), 1000 * cos (_g * 360 / (lc_ownerCapture select 4)), 0];
            for "_i" from 1 to (lc_ownerCapture select 3) do {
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
        for "_v" from 1 to (lc_ownerCapture select 5) do {
            private _group = createGroup west;
            _group setVariable ["acex_headless_blacklist", true, true];
            private _pos = _base vectorAdd [_v * 25, 0, 0];
            private _car = createVehicle ["B_MRAP_01_F", _pos, [], 0, "NONE"];
            private _driver = _group createUnit ["B_Soldier_F", _pos, [], 0, "NONE"];
            _car allowDamage false;
            _driver allowDamage false;
            _driver moveInDriver _car;
            _objects append [_car, _driver];
            private _wp = _group addWaypoint [_base vectorAdd [500, 500, 0], 0];
            _wp setWaypointType "MOVE";
            _wp = _group addWaypoint [_pos, 0];
            _wp setWaypointType "CYCLE";
            _groups pushBack [_group, _owner];
            if (_owner != 2) then {_group setGroupOwner _owner};
        };
    } forEach _owners;
    {_objects pushBackUnique _x} forEach (allPlayers select {!(_x isKindOf "HeadlessClient_F")});
    missionNamespace setVariable ["lc_ownerObjects", _objects, true];
    waitUntil {sleep 1; {_x params ["_group", "_owner"]; groupOwner _group != _owner} count _groups == 0};
    sleep (lc_ownerCapture select 6);
    missionNamespace setVariable ["lc_ownerStart", true, true];
};
waitUntil {sleep 0.1; missionNamespace getVariable ["lc_ownerStart", false]};
lc_ownerInterval = 1 / (lc_ownerCapture select 0);
lc_ownerDuration = lc_ownerCapture select 1;
lc_ownerRole = _role;
lc_ownerSlot = _slot;
lc_ownerStage = 0;
lc_ownerDone = false;
lc_ownerWindowStart = diag_tickTime;
diag_log text format ["[LCOWNER] WINDOW %1 %2 0 %3", _role, _slot, lc_ownerWindowStart];
lc_ownerHandler = addMissionEventHandler ["EachFrame", {
    private _now = diag_tickTime;
    if (_now - lc_ownerWindowStart >= lc_ownerDuration) then {
        lc_ownerStage = lc_ownerStage + 1;
        lc_ownerWindowStart = _now;
        diag_log text format ["[LCOWNER] WINDOW %1 %2 %3 %4", lc_ownerRole, lc_ownerSlot, lc_ownerStage, _now];
        if (lc_ownerStage < 3) then {
            lc_ownerWindow = ["off1", "on", "off2"] select lc_ownerStage;
            if (lc_ownerStage == 1) then {lc_ownerNext = _now};
        };
    };
    if (lc_ownerStage == 3) exitWith {
        removeMissionEventHandler ["EachFrame", lc_ownerHandler];
        lc_ownerDone = true;
    };
    if (lc_ownerWindow == "on" && {_now >= lc_ownerNext}) then {
        lc_ownerNext = (lc_ownerNext + lc_ownerInterval) max _now;
        private _start = diag_tickTime;
        private _stamp = systemTimeUTC select [3, 4];
        {
            if (local _x) then {
                lc_ownerRows pushBack [_stamp, netId _x, (getPosASL _x) apply {_x toFixed 2}, vectorDir _x, velocity _x, animationState _x, stance _x];
            };
        } forEach (missionNamespace getVariable ["lc_ownerObjects", []]);
        lc_ownerTimes pushBack ((diag_tickTime - _start) * 1000);
    };
    if (_now - lc_ownerFpsLast >= 1) then {
        lc_ownerFpsLast = _now;
        lc_ownerFps pushBack [lc_ownerWindow, diag_fps, diag_fpsMin, diag_frameNo];
    };
}];
waitUntil {sleep 0.1; lc_ownerDone};
sleep 10;
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 on", _role, _slot, count lc_ownerRows];
{diag_log text format ["[LCOWNER] ROW %1", str _x]} forEach lc_ownerRows;
diag_log text format ["[LCOWNER] END %1 %2 %3 on", _role, _slot, count lc_ownerRows];
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
{diag_log text format ["[LCOWNER] FPS %1", str _x]} forEach lc_ownerFps;
diag_log text format ["[LCOWNER] END %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 times", _role, _slot, count lc_ownerTimes];
{diag_log text format ["[LCOWNER] TIME [%1]", _x]} forEach lc_ownerTimes;
diag_log text format ["[LCOWNER] END %1 %2 %3 times", _role, _slot, count lc_ownerTimes];
