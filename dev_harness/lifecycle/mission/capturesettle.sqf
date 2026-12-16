#define PREFIX lcsettle
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
INFO("start");
waitUntil {sleep 1; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _runId = missionNamespace getVariable ["uksf_telemetry_runId", ""];
INFO_1("run %1",_runId);
private _fail = {
    params ["_reason"];
    INFO_1("fail %1",_reason);
};
private _group = createGroup west;
_group setVariable ["acex_headless_blacklist", true, true];
private _unit = _group createUnit ["B_Soldier_F", [14600, 16700, 0], [], 0, "NONE"];
_unit disableAI "ALL";
_unit allowDamage false;
_unit setDir 90;
_unit setVariable ["lc_settleShot", objNull];
_unit addEventHandler ["FiredMan", {
    params ["_unit", "", "", "", "", "", "_projectile"];
    if (isNull (_unit getVariable ["lc_settleShot", objNull])) then {_unit setVariable ["lc_settleShot", _projectile]};
}];
private _magazine = "Chemlight_green";
private _muzzle = "";
{
    if (_magazine in getArray (configFile >> "CfgWeapons" >> "Throw" >> _x >> "magazines")) exitWith {_muzzle = _x};
} forEach getArray (configFile >> "CfgWeapons" >> "Throw" >> "muzzles");
_unit addMagazine _magazine;
private _ready = diag_tickTime + 10;
waitUntil {sleep 0.2; (_unit getVariable ["uksf_telemetry_captureSerial", -1]) >= 0 || {diag_tickTime > _ready}};
private _throwDeadline = diag_tickTime + 10;
waitUntil {
    if (isNull (_unit getVariable ["lc_settleShot", objNull])) then {_unit forceWeaponFire [_muzzle, _muzzle]};
    sleep 0.5;
    !isNull (_unit getVariable ["lc_settleShot", objNull]) || {diag_tickTime > _throwDeadline}
};
private _projectile = _unit getVariable ["lc_settleShot", objNull];
if (isNull _projectile) exitWith {[format ["no throw from muzzle %1", _muzzle]] call _fail};
private _producer = missionNamespace getVariable ["uksf_telemetry_producerId", 0];
private _seq = _projectile getVariable ["uksf_telemetry_shotSeq", -1];
INFO_4("shot %1 %2 %3 %4",_producer,_seq,typeOf _projectile,_muzzle);
private _restDeadline = diag_tickTime + 30;
private _stillSince = -1;
waitUntil {
    sleep 0.1;
    if (!isNull _projectile) then {
        if ((vectorMagnitude velocity _projectile) < 0.05) then {
            if (_stillSince < 0) then {_stillSince = diag_tickTime};
        } else {
            _stillSince = -1;
        };
    };
    isNull _projectile || {_stillSince >= 0 && {diag_tickTime - _stillSince >= 1}} || {diag_tickTime > _restDeadline}
};
if (isNull _projectile) exitWith {[format ["projectile %1 disappeared before rest", _seq]] call _fail};
if (_stillSince < 0 || {diag_tickTime - _stillSince < 1}) exitWith {[format ["projectile %1 still moving after 30 s", _seq]] call _fail};
[8, ["lcSettleRest", _seq]] call uksf_telemetry_fnc_eventEmit;
private _rest = getPosASL _projectile;
INFO_4("rest %1 %2 %3 %4",_seq,_rest select 0,_rest select 1,_rest select 2);
private _quietUntil = diag_tickTime + 5;
waitUntil {sleep 0.1; isNull _projectile || {diag_tickTime >= _quietUntil}};
if (isNull _projectile) exitWith {[format ["projectile %1 disappeared during the quiet interval", _seq]] call _fail};
[8, ["lcSettleQuiet", _seq]] call uksf_telemetry_fnc_eventEmit;
INFO_3("done %1 %2 %3",_producer,_seq,(getPosASL _projectile) vectorDistance _rest);
