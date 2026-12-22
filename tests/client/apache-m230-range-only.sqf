uksf_vt_failures = 0;
private _check = {
    params ["_label", "_pass", "_detail"];
    if (!_pass) then {uksf_vt_failures = uksf_vt_failures + 1};
    format ["case=%1 result=%2 %3", _label, ["FAIL", "PASS"] select _pass, _detail] call vc_fnc_log;
};

private _heli = createVehicle ["uksf_air_apache_aac", [1000, 1000, 150], [], 0, "FLY"];
private _memory = (_heli selectionNames "Memory") apply {toLower _x};
private _particles = "true" configClasses (configFile >> "CfgWeapons" >> "uksf_air_apache_m230" >> "GunParticles");
private _missing = (_particles apply {toLower getText (_x >> "positionName")}) select {!(_x in _memory)};
private _cartridges = _particles select {(getText (_x >> "effectName")) find "Cartridge" >= 0};
["casing_effects_on_model_points", _missing isEqualTo [] && {count _cartridges == 1}, format ["missingPoints=%1 cartridgeEffects=%2", _missing, _cartridges apply {configName _x}]] call _check;
_heli setDir 0;
_heli allowDamage false;
createVehicleCrew _heli;
_heli flyInHeight 150;
(driver _heli) doMove [1000, 1000, 0];
(driver _heli) setBehaviour "CARELESS";
deleteVehicle gunner _heli;
uiSleep 0.5;
player moveInGunner _heli;
_heli selectWeaponTurret ["uksf_air_apache_m230", [0]];
player switchCamera "GUNNER";
uiSleep 20;
format ["setup heli=%1 speed=%2", getPosATL _heli, speed _heli] call vc_fnc_log;

private _ground = {
    params ["_x", "_y"];
    [_x, _y, getTerrainHeightASL [_x, _y]]
};
private _lased = [1000, 2000] call _ground;
uksf_vt_impacts = [];
uksf_vt_burst = "";
uksf_vt_groundAlong = {
    params ["_from", "_dir", "_heli"];
    (lineIntersectsSurfaces [_from, _from vectorAdd (_dir vectorMultiply 3000), _heli, objNull, true, 1, "VIEW", "GEOM"]) param [0, [[0, 0, 0]]] select 0
};
_heli addEventHandler ["Fired", {
    params ["_heli", "_weapon", "", "", "", "", "_projectile"];
    private _eye = AGLToASL positionCameraToWorld [0, 0, 0];
    private _camera = [_eye, vectorNormalized ((AGLToASL positionCameraToWorld [0, 0, 1]) vectorDiff _eye), _heli] call uksf_vt_groundAlong;
    private _bore = [_heli modelToWorldVisualWorld (_heli selectionPosition "gunnerview"), _heli weaponDirection _weapon, _heli] call uksf_vt_groundAlong;
    _projectile setVariable ["uksf_vt_aim", [_camera, _bore, uksf_vt_burst]];
    _projectile addEventHandler ["Explode", {
        params ["_projectile", "_pos"];
        (_projectile getVariable ["uksf_vt_aim", [[0, 0, 0], [0, 0, 0], ""]]) params ["_camera", "_bore", "_burst"];
        if (_burst isEqualTo uksf_vt_burst) then {uksf_vt_impacts pushBack [_pos, _camera, _bore]};
    }];
}];

private _aimAt = {
    params ["_point", ["_settle", 4]];
    _heli lockCameraTo [ASLToAGL _point, [0], true];
    uiSleep _settle;
};

private _burst = {
    params ["_label", "_points", "_settle", "_shotsPerPoint"];
    uksf_vt_impacts = [];
    uksf_vt_burst = _label;
    {
        [_x, _settle] call _aimAt;
        for "_i" from 1 to _shotsPerPoint do {
            [_heli, "uksf_air_apache_m230", [0]] call BIS_fnc_fire;
            uiSleep 0.1;
        };
    } forEach _points;
    uiSleep 5;
    format ["burst %1 heli=%2 speed=%3", _label, getPosATL _heli, speed _heli] call vc_fnc_log;
    private _median = {
        if (_this isEqualTo []) exitWith {999};
        private _sorted = +_this;
        _sorted sort true;
        _sorted select floor (count _sorted / 2)
    };
    format ["raw %1 %2", _label, uksf_vt_impacts apply {_x apply {[round (_x select 0), round (_x select 1)]}}] call vc_fnc_log;
    private _near = uksf_vt_impacts select {((_x select 0) distance2D (_x select 1)) < 300};
    private _toCamera = _near apply {round ((_x select 0) distance2D (_x select 1))};
    private _toBore = _near apply {round ((_x select 0) distance2D (_x select 2))};
    private _cameraToBore = _near apply {round ((_x select 1) distance2D (_x select 2))};
    private _cameraOffLase = _near apply {round ((_x select 1) distance2D _lased)};
    private _toLased = _near apply {round ((_x select 0) distance2D _lased)};
    format ["impacts %1 total=%2 toCamera=%3 toBore=%4 cameraToBore=%5 cameraOffLase=%6 toLased=%7", _label, count uksf_vt_impacts, _toCamera, _toBore, _cameraToBore, _cameraOffLase, _toLased] call vc_fnc_log;
    [_toCamera call _median, _toLased call _median, count _near, _toBore call _median, _cameraToBore call _median, _cameraOffLase call _median]
};

[_lased] call _aimAt;
private _laseOk = call uksf_air_apache_fnc_fcsLase;
private _range = _heli getVariable ["uksf_air_apache_fcsRange", -1];
private _eye = AGLToASL positionCameraToWorld [0, 0, 0];
format ["lase state=%5 range=%1 trueSlantFromCamera=%2 wind=%3 aceWind=%4", _range, round (_eye distance _lased), wind, missionNamespace getVariable ["ace_winddeflection_enabled", "?"], missionNamespace getVariable ["uksf_air_apache_fcsLaseState", []]] call vc_fnc_log;
["lase_sets_range", _laseOk && {_range > 900} && {_range < 1100}, format ["lased=%1 range=%2", _laseOk, _range]] call _check;

{
    _x params ["_label", "_offsets", "_settle", "_shotsPerPoint", "_minCameraToBore"];
    private _offset = _offsets select 0;
    ([_label, _offsets apply {[1000 + _x, 2000] call _ground}, _settle, _shotsPerPoint] call _burst) params ["_toCamera", "_toLased", "_count", "_toBore", "_cameraToBore", "_cameraOffLase"];
    private _geometry = [_cameraOffLase >= abs _offset * 0.6, _cameraToBore >= _minCameraToBore] select (_minCameraToBore > 0);
    private _hits = _count >= 2 && {_toCamera < 8} && {_minCameraToBore == 0 || {_toBore > _toCamera + 8}};
    [_label, _geometry && _hits, format ["offset=%1 impacts=%2 medianToCamera=%3 medianToBore=%4 medianCameraToBore=%5 medianCameraOffLase=%6 medianToLased=%7 geometryOk=%8", _offset, _count, _toCamera, _toBore, _cameraToBore, _cameraOffLase, _toLased, _geometry]] call _check;
} forEach [
    ["camera_on_lased_point", [0], 4, 8, 0],
    ["camera_25m_off_lased_point", [25], 4, 8, 0],
    ["camera_60m_off_lased_point", [60], 4, 8, 0],
    ["camera_slewing_ahead_of_gun", [-60, 60, -60, 60, -60, 60, -60, 60, -60, 60], 0.15, 1, 10]
];

format ["summary failures=%1", uksf_vt_failures] call vc_fnc_log;
call vc_fnc_done;
