uksf_vt_failures = 0;
uksf_vt_ammo = "ACE_Hellfire_AGM114K";

private _check = {
    params ["_label", "_pass", "_detail"];
    if (!_pass) then {uksf_vt_failures = uksf_vt_failures + 1};
    format ["case=%1 result=%2 %3", _label, ["FAIL", "PASS"] select _pass, _detail] call vc_fnc_log;
};

private _crew = {
    params ["_playerSeat"];
    private _vehicle = createVehicle ["uksf_air_apache_aac", [300, 300, 0], [], 0, "CAN_COLLIDE"];
    _vehicle allowDamage false;
    createVehicleCrew _vehicle;
    if (_playerSeat isEqualTo "driver") then {
        deleteVehicle driver _vehicle;
        uiSleep 0.5;
        player moveInDriver _vehicle;
    } else {
        deleteVehicle gunner _vehicle;
        uiSleep 0.5;
        player moveInGunner _vehicle;
    };
    uiSleep 2;
    _vehicle
};

private _dismount = {
    params ["_vehicle"];
    moveOut player;
    uiSleep 0.5;
    {deleteVehicle _x} forEach crew _vehicle;
    deleteVehicle _vehicle;
    uiSleep 0.5;
};

private _target = {
    params ["_vehicle", "_firedArgs"];
    private _decoy = createVehicle ["O_MRAP_02_F", [900, 300, 0], [], 0, "CAN_COLLIDE"];
    _vehicle setVariable ["ace_missileguidance_target", nil];
    _vehicle setVariable ["ace_missileguidance_vanilla_target", _decoy];
    private _projectile = createVehicle [uksf_vt_ammo, [300, 300, 500], [], 0, "CAN_COLLIDE"];
    private _fired = [_vehicle, "", "", "", uksf_vt_ammo, "", _projectile] + _firedArgs;
    private _args = _fired call ace_missileguidance_fnc_onFiredGetArgs;
    private _result = _args select 1 select 1 select 0;
    private _usedDecoy = _result isEqualTo _decoy;
    deleteVehicle _projectile;
    deleteVehicle _decoy;
    _usedDecoy
};

private _guidanceStarts = {
    params ["_vehicle", "_gunner"];
    private _projectile = createVehicle [uksf_vt_ammo, [300, 300, 500], [], 0, "CAN_COLLIDE"];
    private _before = count cba_common_PFHhandles;
    [_vehicle, "", "", "", uksf_vt_ammo, "", _projectile, _gunner] call ace_missileguidance_fnc_onFired;
    private _started = count cba_common_PFHhandles > _before;
    deleteVehicle _projectile;
    uiSleep 0.3;
    _started
};

private _vehicle = ["gunner"] call _crew;
private _gunner = gunner _vehicle;
["setup_player_gunner_ai_pilot", isPlayer _gunner && {!isPlayer _vehicle}, format ["gunnerIsPlayer=%1 vehicleIsPlayer=%2", isPlayer _gunner, isPlayer _vehicle]] call _check;
["player_gunner_fires", !([_vehicle, [_gunner]] call _target), "expect player branch"] call _check;
["ai_pilot_fires", [_vehicle, [driver _vehicle]] call _target, "expect AI branch"] call _check;
[_vehicle] call _dismount;

_vehicle = ["driver"] call _crew;
_gunner = gunner _vehicle;
["setup_ai_gunner_player_pilot", !isPlayer _gunner && {isPlayer _vehicle} && {driver _vehicle isEqualTo player}, format ["gunnerIsPlayer=%1 vehicleIsPlayer=%2", isPlayer _gunner, isPlayer _vehicle]] call _check;
["ai_gunner_fires", [_vehicle, [_gunner]] call _target, "expect AI branch"] call _check;
["player_pilot_fires", !([_vehicle, [player]] call _target), "expect player branch"] call _check;
["gunner_null_uses_vehicle", !([_vehicle, [objNull]] call _target), "expect player branch from isPlayer vehicle"] call _check;
["gunner_missing_uses_vehicle", !([_vehicle, []] call _target), "expect player branch from isPlayer vehicle"] call _check;

private _enabled = ace_missileguidance_enabled;
ace_missileguidance_enabled = 1;
["players_only_gate_ai_gunner", !([_vehicle, _gunner] call _guidanceStarts), "expect no guidance"] call _check;
["players_only_gate_player_pilot", [_vehicle, player] call _guidanceStarts, "expect guidance"] call _check;
ace_missileguidance_enabled = _enabled;
[_vehicle] call _dismount;

format ["summary failures=%1", uksf_vt_failures] call vc_fnc_log;
call vc_fnc_done;
