uksf_vt_failures = 0;
uksf_vt_ace = createHashMap;
uksf_vt_wind = 0;
uksf_vt_turrets = [];
uksf_vt_raw = 0;
{
    private _name = _x;
    [_name, compile format ["uksf_vt_ace set ['%1', (uksf_vt_ace getOrDefault ['%1', 0]) + 1];", _name]] call CBA_fnc_addEventHandler;
} forEach ["ace_firedPlayer", "ace_firedPlayerVehicle", "ace_firedPlayerVehicleNonLocal", "ace_firedNonPlayerVehicle"];
["ace_firedPlayerVehicle", {
    params ["", "", "", "", "", "", "_projectile"];
    uksf_vt_turrets pushBackUnique (["nil", _turret] select !isNil "_turret");
    if ((ace_winddeflection_trackedBullets findIf {(_x select 0) isEqualTo _projectile}) >= 0) then {uksf_vt_wind = uksf_vt_wind + 1};
}] call CBA_fnc_addEventHandler;

private _case = {
    params ["_label", "_class", "_seat", "_weapon", "_turret", "_expectEvent", "_expectWind"];
    private _vehicle = createVehicle [_class, [300, 300, 0], [], 0, "CAN_COLLIDE"];
    _vehicle allowDamage false;
    createVehicleCrew _vehicle;
    switch (_seat) do {
        case "driver": {
            deleteVehicle driver _vehicle;
            uiSleep 0.5;
            player moveInDriver _vehicle;
        };
        case "gunner": {
            deleteVehicle gunner _vehicle;
            uiSleep 0.5;
            player moveInGunner _vehicle;
        };
        default {};
    };
    uiSleep 2;
    uksf_vt_ace = createHashMap;
    uksf_vt_wind = 0;
    uksf_vt_turrets = [];
    uksf_vt_raw = 0;
    _vehicle addEventHandler ["Fired", {uksf_vt_raw = uksf_vt_raw + 1}];
    _vehicle selectWeaponTurret [_weapon, _turret];
    for "_i" from 1 to 5 do {
        [_vehicle, _weapon, _turret] call BIS_fnc_fire;
        uiSleep 0.3;
    };
    uiSleep 1;
    private _count = uksf_vt_ace getOrDefault [_expectEvent, 0];
    private _others = 0;
    {if (_x != _expectEvent) then {_others = _others + _y}} forEach uksf_vt_ace;
    private _turretOk = _expectEvent != "ace_firedPlayerVehicle" || {uksf_vt_turrets isEqualTo [_turret]};
    private _pass = _count > 0 && {_count == uksf_vt_raw} && {_others == 0} && {(uksf_vt_wind == _count) isEqualTo _expectWind} && _turretOk;
    if (!_pass) then {uksf_vt_failures = uksf_vt_failures + 1};
    format ["case=%1 result=%2 expectEvent=%3 count=%4 otherEvents=%5 windTracked=%6 expectWind=%7 raw=%8 turrets=%9 ace=%10", _label, ["FAIL", "PASS"] select _pass, _expectEvent, _count, _others, uksf_vt_wind, _expectWind, uksf_vt_raw, uksf_vt_turrets, uksf_vt_ace] call vc_fnc_log;
    moveOut player;
    uiSleep 0.5;
    {deleteVehicle _x} forEach crew _vehicle;
    deleteVehicle _vehicle;
    uiSleep 0.5;
};

format ["setup windVehicle=%1 advancedBallistics=%2", ace_winddeflection_vehicleEnabled, ace_advanced_ballistics_enabled] call vc_fnc_log;
["typhoon_player_pilot_gun", "uksf_air_typhoon_raf", "driver", "EAWS_BK27", [-1], "ace_firedPlayerVehicle", true] call _case;
["apache_player_gunner_gun", "uksf_air_apache_aac", "gunner", "uksf_air_apache_m230", [0], "ace_firedPlayerVehicle", true] call _case;
["typhoon_ai_pilot_gun", "uksf_air_typhoon_raf", "none", "EAWS_BK27", [-1], "ace_firedNonPlayerVehicle", false] call _case;
["apache_player_pilot_ai_gunner_gun", "uksf_air_apache_aac", "driver", "uksf_air_apache_m230", [0], "ace_firedNonPlayerVehicle", false] call _case;

format ["summary failures=%1", uksf_vt_failures] call vc_fnc_log;
call vc_fnc_done;
