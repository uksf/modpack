uksf_vt_ace = createHashMap;
{
    private _name = _x;
    [_name, compile format ["uksf_vt_ace set ['%1', (uksf_vt_ace getOrDefault ['%1', 0]) + 1];", _name]] call CBA_fnc_addEventHandler;
} forEach ["ace_firedPlayer", "ace_firedPlayerVehicle", "ace_firedNonPlayerVehicle", "ace_firedPlayerVehicleNonLocal"];

format ["setup enabled=%1 started=%2 uid=%3", uksf_statistics_enabled, uksf_statistics_collectionStarted, getPlayerUID player] call vc_fnc_log;

uksf_vt_failures = 0;

private _shotEvents = {
    uksf_statistics_eventBuffer select {(_x get "type") isEqualTo "shot"}
};

private _case = {
    params ["_label", "_class", "_pos", "_seat", "_weapon", "_turret", "_expectRecorded"];
    private _vehicle = createVehicle [_class, _pos, [], 0, "CAN_COLLIDE"];
    _vehicle allowDamage false;
    createVehicleCrew _vehicle;
    if (_seat in ["driver", "driverWithAiGunner"]) then {
        deleteVehicle driver _vehicle;
        uiSleep 0.5;
        player moveInDriver _vehicle;
    } else {
        deleteVehicle gunner _vehicle;
        uiSleep 0.5;
        player moveInGunner _vehicle;
    };
    uiSleep 2;
    if (_weapon isEqualTo "") then {_weapon = (_vehicle weaponsTurret _turret) param [0, ""]};
    uksf_vt_raw = 0;
    _vehicle addEventHandler ["Fired", {uksf_vt_raw = uksf_vt_raw + 1}];
    uksf_vt_ace = createHashMap;
    uksf_statistics_eventBuffer = [];
    _vehicle selectWeaponTurret [_weapon, _turret];
    for "_i" from 1 to 5 do {
        [_vehicle, _weapon, _turret] call BIS_fnc_fire;
        uiSleep 0.3;
    };
    uiSleep 1;
    private _shots = call _shotEvents;
    private _recorded = count _shots;
    private _expected = [0, uksf_vt_raw] select _expectRecorded;
    private _uids = _shots apply {_x get "uid"};
    private _creditedToPlayer = _uids findIf {_x isNotEqualTo getPlayerUID player} isEqualTo -1;
    private _pass = (vehicle player isEqualTo _vehicle) && {uksf_vt_raw > 0} && {_recorded isEqualTo _expected} && {_creditedToPlayer};
    if (!_pass) then {uksf_vt_failures = uksf_vt_failures + 1};
    format ["case=%1 result=%2 weapon=%3 playerSeat=%4 fired=%5 recorded=%6 expected=%7 uids=%8 ace=%9", _label, ["FAIL", "PASS"] select _pass, _weapon, _vehicle unitTurret player, uksf_vt_raw, _recorded, _expected, _uids arrayIntersect _uids, uksf_vt_ace] call vc_fnc_log;
    moveOut player;
    uiSleep 0.5;
    {deleteVehicle _x} forEach crew _vehicle;
    deleteVehicle _vehicle;
    uiSleep 0.5;
};

["typhoon_pilot_gun", "uksf_air_typhoon_raf", [200, 200, 0], "driver", "EAWS_BK27", [-1], true] call _case;
["apache_gunner_gun", "uksf_air_apache_aac", [300, 300, 0], "gunner", "uksf_air_apache_m230", [0], true] call _case;
["apache_player_pilot_ai_gunner_gun", "uksf_air_apache_aac", [400, 400, 0], "driverWithAiGunner", "uksf_air_apache_m230", [0], false] call _case;

format ["summary failures=%1", uksf_vt_failures] call vc_fnc_log;
call vc_fnc_done;
