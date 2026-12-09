lc_ownerRows = [];
lc_ownerFps = [];
lc_ownerLast = -1;
lc_ownerFpsLast = -1;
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
    {
        private _owner = _x;
        private _base = [15360 + _forEachIndex * 35, 15860, 0];
        private _group = createGroup west;
        _group setVariable ["acex_headless_blacklist", true, true];
        for "_i" from 1 to (lc_ownerCapture select 3) do {
            private _unit = _group createUnit ["B_Soldier_F", _base vectorAdd [_i * 2, 0, 0], [], 0, "NONE"];
            _objects pushBack _unit;
        };
        private _car = createVehicle ["B_MRAP_01_F", _base vectorAdd [0, 8, 0], [], 0, "NONE"];
        _objects pushBack _car;
        (units _group select 0) moveInDriver _car;
        private _wp = _group addWaypoint [_base vectorAdd [200, 0, 0], 0];
        _wp setWaypointType "MOVE";
        _wp = _group addWaypoint [_base, 0];
        _wp setWaypointType "CYCLE";
        if (_owner != 2) then {
            _group setGroupOwner _owner;
            _car setOwner _owner;
        };
    } forEach _owners;
    {_objects pushBackUnique _x} forEach (allPlayers select {!(_x isKindOf "HeadlessClient_F")});
    missionNamespace setVariable ["lc_ownerObjects", _objects, true];
    sleep 15;
    missionNamespace setVariable ["lc_ownerStart", true, true];
};
waitUntil {sleep 0.1; missionNamespace getVariable ["lc_ownerStart", false]};
private _rate = lc_ownerCapture select 0;
private _seconds = lc_ownerCapture select 1;
lc_ownerInterval = 1 / _rate;
lc_ownerHandler = addMissionEventHandler ["EachFrame", {
    private _now = diag_tickTime;
    if (_now - lc_ownerLast >= lc_ownerInterval) then {
        lc_ownerLast = _now;
        private _utc = systemTimeUTC;
        private _stamp = [_utc select 3, (_utc select 4) * 60000 + (_utc select 5) * 1000 + (_utc select 6)];
        {
            if (local _x) then {
                lc_ownerRows pushBack [_stamp, netId _x, (getPosASL _x) apply {_x toFixed 2}, vectorDir _x, velocity _x, animationState _x, stance _x];
            };
        } forEach (missionNamespace getVariable ["lc_ownerObjects", []]);
    };
    if (_now - lc_ownerFpsLast >= 1) then {
        lc_ownerFpsLast = _now;
        lc_ownerFps pushBack ["on", diag_fps, diag_fpsMin, diag_frameNo];
    };
}];
sleep _seconds;
removeMissionEventHandler ["EachFrame", lc_ownerHandler];
if (lc_ownerCapture select 2) then {
    private _end = diag_tickTime + _seconds;
    while {diag_tickTime < _end} do {
        lc_ownerFps pushBack ["off", diag_fps, diag_fpsMin, diag_frameNo];
        sleep 1;
    };
};
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 on", _role, _slot, count lc_ownerRows];
{diag_log text format ["[LCOWNER] ROW %1", str _x]} forEach lc_ownerRows;
diag_log text format ["[LCOWNER] END %1 %2 %3 on", _role, _slot, count lc_ownerRows];
diag_log text format ["[LCOWNER] BEGIN %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
{diag_log text format ["[LCOWNER] FPS %1", str _x]} forEach lc_ownerFps;
diag_log text format ["[LCOWNER] END %1 %2 %3 fps", _role, _slot, count lc_ownerFps];
