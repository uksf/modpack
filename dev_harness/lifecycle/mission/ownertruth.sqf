lc_fnc_ownerTruthSpawn = {
    params ["_owner", "_base", "_first", "_objects", "_groups", "_vehicleOwners"];
    private _truth = [];
    private _infantry = _objects select _first;
    private _infGroup = group _infantry;
    private _oldInfWaypoints = waypoints _infGroup;
    reverse _oldInfWaypoints;
    {deleteWaypoint _x} forEach _oldInfWaypoints;
    _infGroup setSpeedMode "FULL";
    private _infBase = getPosATL _infantry;
    {
        private _wp = _infGroup addWaypoint [_infBase vectorAdd _x, 0];
        _wp setWaypointType "MOVE";
        _wp setWaypointTimeout [2, 2, 2];
    } forEach [[100, 0, 0], [100, 100, 0], [0, 100, 0]];
    private _wp = _infGroup addWaypoint [_infBase, 0];
    _wp setWaypointType "CYCLE";
    _truth pushBack ["infantry", _infantry];
    private _carIndex = _first + (lc_ownerCapture select 3) * (lc_ownerCapture select 4);
    private _car = _objects select _carIndex;
    _truth pushBack ["ground", _car];
    private _carGroup = group driver _car;
    private _oldCarWaypoints = waypoints _carGroup;
    reverse _oldCarWaypoints;
    {deleteWaypoint _x} forEach _oldCarWaypoints;
    {
        private _wp = _carGroup addWaypoint [_base vectorAdd _x, 0];
        _wp setWaypointType "MOVE";
        _wp setWaypointTimeout [3, 3, 3];
    } forEach [[300, 0, 0], [300, 300, 0], [0, 300, 0]];
    _wp = _carGroup addWaypoint [_base, 0];
    _wp setWaypointType "CYCLE";
    {
        _x params ["_kind", "_type", "_height", "_side"];
        private _airGroup = createGroup west;
        _airGroup setVariable ["acex_headless_blacklist", true, true];
        private _pos = _base vectorAdd [0, _side, _height];
        private _air = createVehicle [_type, _pos, [], 0, "FLY"];
        private _pilot = _airGroup createUnit ["B_Helipilot_F", _pos, [], 0, "NONE"];
        _pilot moveInDriver _air;
        _air allowDamage false;
        _pilot allowDamage false;
        _air flyInHeight _height;
        _airGroup setSpeedMode "FULL";
        if (_kind == "jet") then {_air setVelocityModelSpace [0, 166.67, 0]};
        {
            private _wp = _airGroup addWaypoint [_base vectorAdd _x, 0];
            _wp setWaypointType "MOVE";
        } forEach [[_side, _side, _height], [_side, -_side, _height], [-_side, -_side, _height]];
        private _wp = _airGroup addWaypoint [_base vectorAdd [-_side, _side, _height], 0];
        _wp setWaypointType "CYCLE";
        _groups pushBack [_airGroup, _owner];
        if (_owner != 2) then {_airGroup setGroupOwner _owner};
        _objects pushBack _air;
        _vehicleOwners pushBack [_air, _owner];
        _truth pushBack [_kind, _air];
    } forEach [["helicopter", "B_Heli_Light_01_F", 150, 1000], ["jet", "B_Plane_CAS_01_dynamicLoadout_F", 500, 5000]];
    _objects deleteAt (_first + 1);
    _objects deleteAt (_first + 1);
    _truth
};
