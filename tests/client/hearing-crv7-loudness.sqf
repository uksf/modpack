uksf_vt_failures = 0;
private _check = {
    params ["_label", "_pass", "_detail"];
    if (!_pass) then {uksf_vt_failures = uksf_vt_failures + 1};
    format ["case=%1 result=%2 %3", _label, ["FAIL", "PASS"] select _pass, _detail] call vc_fnc_log;
};

{
    _x params ["_magazine", "_expected"];
    private _value = _magazine call ace_hearing_fnc_getAmmoLoudness;
    private _shown = if (isNil "_value") then {"nil"} else {_value};
    [_magazine, !isNil "_value" && {abs (_value - _expected) < 0.001}, format ["loudness=%1 expected=%2", _shown, _expected]] call _check;
} forEach [
    ["CUP_PylonPod_19Rnd_CRV7_HE_M", 0.5315],
    ["CUP_PylonPod_19Rnd_CRV7_FAT_M", 0.5315],
    ["UK3CB_BAF_PylonPod_19Rnd_CRV7_PG_HEISAP", 0.5315],
    ["UK3CB_BAF_PylonPod_19Rnd_CRV7_PG_FAT", 0.5315],
    ["rksla3_mag_crv7_M151_lau5003_x19", 0.5315],
    ["rksla3_aw159_lau5003_crv7_mag_M151_x19", 0.5315],
    ["CUP_1200Rnd_TE1_Red_Tracer_30x113mm_M789_HEDP_M", 0.167097]
];

private _heli = createVehicle ["uksf_air_apache_aac", [1000, 1000, 0], [], 0, "CAN_COLLIDE"];
_heli allowDamage false;
createVehicleCrew _heli;
deleteVehicle gunner _heli;
uiSleep 0.5;
player moveInGunner _heli;
uiSleep 1;
{_heli setPylonLoadout [_forEachIndex + 1, "UK3CB_BAF_PylonPod_19Rnd_CRV7_PG_HEISAP", true, [0]]} forEach getAllPylonsInfo _heli;
uiSleep 2;
private _weapon = (_heli weaponsTurret [0]) select {_x find "CRV7" >= 0} param [0, ""];
ace_hearing_deafnessDV = 0;
ace_hearing_deafnessPrior = 0;
private _peak = 0;
for "_i" from 1 to 4 do {
    [_heli, _weapon, [0]] call BIS_fnc_fire;
    for "_t" from 1 to 4 do {uiSleep 0.1; _peak = _peak max ace_hearing_deafnessDV};
};
for "_t" from 1 to 20 do {uiSleep 0.1; _peak = _peak max ace_hearing_deafnessDV};
["apache_gunner_4_guided_crv7", _weapon != "" && {_peak > 0} && {_peak < 1}, format ["weapon=%1 peakDeafness=%2 attenuation=%3", _weapon, _peak, ace_common_playerVehAttenuation]] call _check;

format ["summary failures=%1", uksf_vt_failures] call vc_fnc_log;
call vc_fnc_done;
