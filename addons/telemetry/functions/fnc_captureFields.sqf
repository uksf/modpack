#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Build a kind 0 pose. Men include full-precision aim; vehicles include vectorUp.
    Parameter(s):
        0: Object <OBJECT>
        1: Late flag <NUMBER>
        2: Man classification <BOOL>
        3: Cached net id <STRING> (Optional)
    Return Value:
        Pose fields <ARRAY>
    Example:
        [player, 0, true, netId player] call uksf_telemetry_fnc_captureFields
*/
params ["_unit", "_late", "_man", ["_id", ""]];
private _position = getPosASL _unit;
private _direction = vectorDir _unit;
private _velocity = velocity _unit;
if (_id isEqualTo "") then {_id = netId _unit};
if (_man) then {
    private _aim = [0, 0, 0];
    private _weapon = currentWeapon _unit;
    if (_weapon isNotEqualTo "") then {_aim = _unit weaponDirection _weapon};
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _velocity select 0, _velocity select 1, _velocity select 2, animationState _unit, stance _unit, _aim select 0, _aim select 1, _aim select 2, _late]
} else {
    private _up = vectorUp _unit;
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _up select 0, _up select 1, _up select 2, _velocity select 0, _velocity select 1, _velocity select 2, _late]
};
