#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Build a kind 0 pose. Men include full-precision aim; vehicles include vectorUp.
    Parameter(s):
        0: Object <OBJECT>
        1: Late flag <NUMBER>
    Return Value:
        Pose fields <ARRAY>
    Example:
        [player, 0] call uksf_telemetry_fnc_captureFields
*/
params ["_unit", "_late"];
PROFILE_START(reads)
private _position = getPosASL _unit;
private _direction = vectorDir _unit;
private _velocity = velocity _unit;
private _id = netId _unit;
private _man = _unit isKindOf "CAManBase";
private _up = [];
private _aim = [0, 0, 0];
private _animation = "";
private _stance = "";
if (_man) then {
    private _weapon = currentWeapon _unit;
    if (_weapon isNotEqualTo "") then {_aim = _unit weaponDirection _weapon};
    _animation = animationState _unit;
    _stance = stance _unit;
} else {
    _up = vectorUp _unit;
};
PROFILE_STOP(reads)
PROFILE_START(build)
private _fields = if (_man) then {
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _velocity select 0, _velocity select 1, _velocity select 2, _animation, _stance, _aim select 0, _aim select 1, _aim select 2, _late]
} else {
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _up select 0, _up select 1, _up select 2, _velocity select 0, _velocity select 1, _velocity select 2, _late]
};
PROFILE_STOP(build)
_fields
