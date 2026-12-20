#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Switches the weapon spotlight of a vehicle turret on, to IR, or off.
        Runs on the server. The light is attached to the gun muzzle and turns with it.

    Parameter(s):
        0: Vehicle <OBJECT>
        1: Turret path <ARRAY>
        2: Mode, "" for off, "white" or "ir" <STRING>

    Return Value:
        None

    Example:
        [vehicle player, [0], "ir"] call uksf_vehicles_fnc_setSpotlight
*/
params ["_vehicle", "_turret", "_mode"];

if !(_mode in ["", "white", "ir"] && {_turret in ([_vehicle] call FUNC(spotlightTurrets))}) exitWith {};

private _key = format [QGVAR(spotlight_%1), _turret];
private _oldLight = _vehicle getVariable [_key + "_object", objNull];
if ((_vehicle getVariable [_key, ""]) == _mode && {(_mode == "") || {!isNull _oldLight}}) exitWith {};
deleteVehicle _oldLight;
_vehicle setVariable [_key, _mode, true];
if (_mode isEqualTo "") exitWith {};

private _config = [_vehicle, _turret] call CBA_fnc_getTurret;
private _muzzle = getText (_config >> "gunBeg");
private _breech = getText (_config >> "gunEnd");
private _direction = vectorNormalized ((_vehicle selectionPosition _muzzle) vectorDiff (_vehicle selectionPosition _breech));
(_vehicle selectionVectorDirAndUp [_muzzle, "Memory"]) params ["_boneDir", "_boneUp"];
private _boneSide = _boneDir vectorCrossProduct _boneUp;
private _fnc_toBoneSpace = {[_this vectorDotProduct _boneSide, _this vectorDotProduct _boneDir, _this vectorDotProduct _boneUp]};

private _light = createVehicle [[QGVAR(spotlight), QGVAR(spotlightIR)] select (_mode isEqualTo "ir"), [0, 0, 0], [], 0, "CAN_COLLIDE"];
_light attachTo [_vehicle, [0, 0, 0], _muzzle, true];
_light setVectorDirAndUp [_direction call _fnc_toBoneSpace, [0, 0, 1] call _fnc_toBoneSpace];
private _objectKey = _key + "_object";
_vehicle setVariable [_objectKey, _light];

private _objectKeys = _vehicle getVariable [QGVAR(spotlightObjectKeys), []];
_objectKeys pushBackUnique _objectKey;
_vehicle setVariable [QGVAR(spotlightObjectKeys), _objectKeys];

if !(_vehicle getVariable [QGVAR(spotlightCleanupAdded), false]) then {
    _vehicle setVariable [QGVAR(spotlightCleanupAdded), true];
    private _fnc_cleanup = {
        params ["_vehicle"];
        {
            deleteVehicle (_vehicle getVariable [_x, objNull]);
        } forEach (_vehicle getVariable [QGVAR(spotlightObjectKeys), []]);
        _vehicle setVariable [QGVAR(spotlightObjectKeys), []];
    };
    _vehicle addEventHandler ["Killed", _fnc_cleanup];
    _vehicle addEventHandler ["Deleted", _fnc_cleanup];
};
