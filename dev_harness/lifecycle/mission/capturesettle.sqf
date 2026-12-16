if (!isServer) exitWith {};
diag_log "[LCSETTLE] start";
waitUntil {sleep 1; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
diag_log format ["[LCSETTLE] run %1", missionNamespace getVariable ["uksf_telemetry_runId", ""]];
private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
private _unit = _group createUnit ["B_Soldier_F", [14600, 16700, 0], [], 0, "NONE"];
_unit disableAI "ALL";
_unit allowDamage false;
_unit setVariable ["lc_settleShots", []];
_unit addEventHandler ["FiredMan", {
    params ["_unit", "", "", "", "_ammo", "", "_projectile"];
    if (isNull _projectile) exitWith {};
    private _shots = _unit getVariable ["lc_settleShots", []];
    _shots pushBack [netId _projectile, _ammo];
    _unit setVariable ["lc_settleShots", _shots];
    diag_log format ["[LCSETTLE] shot %1 %2", _ammo, netId _projectile];
}];
sleep 2;
{
    _unit addMagazine _x;
} forEach ["Chemlight_green", "SmokeShell"];
_unit selectWeapon "Throw";
{
    _x params ["_muzzle", "_ammo"];
    _unit fire ["Throw", _muzzle, _ammo];
    sleep 0.4;
} forEach [["Chemlight_greenMuzzle", "Chemlight_green"], ["SmokeShellMuzzle", "SmokeShell"], ["HandGrenadeMuzzle", "Chemlight_green"]];
sleep 1;
private _shots = _unit getVariable ["lc_settleShots", []];
if (_shots isEqualTo []) then {
    {
        private _projectile = _x createVehicle [14608, 16700, 1];
        _projectile setVelocity [6, 1, 5];
        [ _projectile, 900 + _forEachIndex, typeOf _projectile ] call uksf_telemetry_fnc_eventProjectile;
        _shots pushBack [netId _projectile, typeOf _projectile];
        diag_log format ["[LCSETTLE] placed %1 %2", typeOf _projectile, netId _projectile];
    } forEach ["Chemlight_green", "SmokeShell"];
};
private _deadline = diag_tickTime + 25;
waitUntil {
    sleep 0.5;
    private _settled = true;
    {
        private _projectile = objectFromNetId (_x select 0);
        if (!isNull _projectile && {(vectorMagnitude velocity _projectile) > 0.05}) then {_settled = false};
    } forEach _shots;
    _settled || {diag_tickTime > _deadline}
};
sleep 2;
private _ids = _shots apply {_x select 0};
diag_log format ["[LCSETTLE] done %1", _ids joinString ","];
