private _player = (allPlayers select {!(_x isKindOf "HeadlessClient_F")}) select 0;
_player setPosATL [14500, 16700, 0];
_player allowDamage false;
sleep 2;
missionNamespace setVariable ["lc_ownerPlayer", _player, true];
private _owners = [2];
{_owners pushBackUnique owner _x} forEach ((entities "HeadlessClient_F") select {isPlayer _x});
private _objects = [_player];
private _groups = [];
private _truth = [];
{
    private _owner = _x;
    private _side = if (_forEachIndex == 0) then {1} else {-1};
    {
        _x params ["_kind", "_distance"];
        private _pos = (getPosATL _player) vectorAdd [_side * _distance, 0, 0];
        private _group = createGroup west;
        _group setVariable ["acex_headless_blacklist", true, true];
        _group setSpeedMode "FULL";
        for "_i" from 0 to 7 do {
            private _unit = _group createUnit ["B_Soldier_F", _pos, [], 5, "NONE"];
            _unit allowDamage false;
            _objects pushBack _unit;
            if (_i < 2) then {_truth pushBack [_kind, _unit]};
        };
        private _wp = _group addWaypoint [_pos vectorAdd [100, 100, 0], 0];
        _wp setWaypointType "MOVE";
        _wp = _group addWaypoint [_pos, 0];
        _wp setWaypointType "CYCLE";
        _groups pushBack [_group, _owner, _kind, _side];
        if (_owner != 2) then {_group setGroupOwner _owner};
    } forEach [["near", 80], ["far", 3500]];
} forEach _owners;
missionNamespace setVariable ["lc_ownerTruth", _truth, true];
missionNamespace setVariable ["lc_ownerObjects", _objects, true];
waitUntil {sleep 1; {_x params ["_group", "_owner"]; groupOwner _group != _owner} count _groups == 0};
[_groups, _player] spawn {
    params ["_groups", "_player"];
    while {alive _player} do {
        {
            _x params ["_group", "_owner", "_kind", "_side"];
            if (_kind == "near") then {
                private _pos = (getPosATL _player) vectorAdd [_side * 80, 40, 0];
                [_group, 1] setWaypointPosition [_pos, 0];
            };
        } forEach _groups;
        sleep 10;
    };
};
sleep (lc_ownerCapture select 6);
missionNamespace setVariable ["lc_ownerStart", true, true];
