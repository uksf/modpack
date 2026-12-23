/*
    Author:
        UKSF
    Description:
        Keep a target number of living AI on this headless client. Two opposing fire teams fight in an arena, replacements walk in for the dead, and everyone else patrols on waypoints on foot or drives one of the crewed vehicles.
        The fire teams hold fire whenever this machine has recorded more shots than the requested rate allows.
    Parameter(s):
        0: Run identifier <STRING>
        1: Case identifier <STRING>
        2: Array text of target living AI, crewed vehicles, shots per hour and lane number <STRING>
    Return Value:
        Whether the load started <BOOL>
    Example:
        ["run", "scenario", "[125,5,6000,0]"] call compile preprocessFileLineNumbers "actions\load.sqf"
*/
params ["", "", "_payload"];
(parseSimpleArray _payload) params ["_target", "_crewed", "_shotsPerHour", "_lane"];
c1_arena = [1500 + 5000 * _lane, 6500, 0];
c1_patrol = [1500 + 5000 * _lane, 1500, 0];
c1_dead = [];

c1_fnc_waypoints = {
    params ["_group", "_radius", "_speed"];
    _group setBehaviour "SAFE";
    _group setCombatMode "BLUE";
    _group setSpeedMode _speed;
    for "_index" from 1 to 4 do {
        private _waypoint = _group addWaypoint [c1_patrol getPos [_radius * sqrt random 1, random 360], 0];
        _waypoint setWaypointType (["MOVE", "CYCLE"] select (_index == 4));
    };
};

c1_fnc_group = {
    params ["_role", "_size"];
    private _side = [west, east] select (_role == 1 || {_role == 2 && {random 1 < 0.5}});
    private _classes = [["O_Soldier_F", "O_Soldier_AR_F", "O_medic_F"], ["B_Soldier_F", "B_Soldier_AR_F", "B_medic_F"]] select (_side isEqualTo west);
    private _position = if (_role == 2) then {
        c1_patrol getPos [900 * sqrt random 1, random 360]
    } else {
        c1_arena vectorAdd [[-120, 120] select _role, random 80 - 40, 0]
    };
    private _group = createGroup [_side, true];
    _group setVariable ["acex_headless_blacklist", true, true];
    for "_index" from 1 to _size do {
        private _unit = _group createUnit [selectRandom _classes, _position, [], 5, "NONE"];
        [_unit] joinSilent _group;
        _unit setVariable ["c1_role", _role];
    };
    if (_role == 2) exitWith {[_group, 900, "LIMITED"] call c1_fnc_waypoints};
    _group setCombatMode "BLUE";
    (_group addWaypoint [c1_arena, 30]) setWaypointType "SAD";
};

c1_fnc_vehicle = {
    params ["_class"];
    private _position = c1_patrol getPos [900 * sqrt random 1, random 360];
    private _vehicle = createVehicle [_class, _position, [], 20, "NONE"];
    private _group = createGroup [west, true];
    _group setVariable ["acex_headless_blacklist", true, true];
    private _driver = _group createUnit ["B_Soldier_F", _position, [], 5, "NONE"];
    _driver moveInDriver _vehicle;
    _driver setVariable ["c1_role", 2];
    [_group, 1200, "NORMAL"] call c1_fnc_waypoints;
};

private _classes = ["B_MRAP_01_F", "B_Truck_01_transport_F", "C_Offroad_01_F"];
for "_index" from 0 to (_crewed - 1) do {
    [_classes select (_index mod count _classes)] call c1_fnc_vehicle;
};

[_target, _shotsPerHour] spawn {
    params ["_target", "_shotsPerHour"];
    private _fighters = 2 max round (_target * 0.1);
    private _wanted = [_fighters, _fighters, _target - 2 * _fighters];
    private _begun = diag_tickTime;
    private _shotsBefore = missionNamespace getVariable ["uksf_telemetry_shotSeq", 0];
    while {true} do {
        private _own = allUnits select {local _x && {(_x getVariable ["c1_role", -1]) >= 0}};
        private _living = _own select {alive _x};
        {
            private _role = _forEachIndex;
            private _short = _x - ({(_x getVariable "c1_role") == _role} count _living);
            if (_short > 0) then {[_role, _short min 5] call c1_fnc_group};
        } forEach _wanted;

        private _shots = (missionNamespace getVariable ["uksf_telemetry_shotSeq", 0]) - _shotsBefore;
        private _mode = ["BLUE", "RED"] select (_shots < _shotsPerHour * (diag_tickTime - _begun) / 3600);
        private _teams = [[], []];
        {
            private _role = _x getVariable "c1_role";
            if (_role < 2) then {(_teams select _role) pushBack _x};
        } forEach _living;
        {
            private _enemies = _teams select (1 - _forEachIndex);
            {
                private _group = _x;
                if (combatMode _group != _mode) then {_group setCombatMode _mode};
                if (_enemies isNotEqualTo []) then {_group reveal [selectRandom _enemies, 4]};
            } forEach (_x apply {group _x} arrayIntersect (_x apply {group _x}));
        } forEach _teams;

        {
            if (local _x && {!(_x in c1_dead)}) then {c1_dead pushBack _x};
        } forEach allDeadMen;
        while {count c1_dead > 30} do {deleteVehicle (c1_dead deleteAt 0)};
        sleep 1;
    };
};
true
