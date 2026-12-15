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
    Return Value:
        Pose fields <ARRAY>
    Example:
        [player, 0, true] call uksf_telemetry_fnc_captureFields
*/
params ["_unit", "_late", "_man"];
PROFILE_START(reads)
private _position = getPosASL _unit;
private _direction = vectorDir _unit;
private _velocity = velocity _unit;
private _id = netId _unit;
if (_man) then {
    private _aim = [0, 0, 0];
    private _weapon = currentWeapon _unit;
    if (_weapon isNotEqualTo "") then {_aim = _unit weaponDirection _weapon};
    private _animation = animationState _unit;
    private _stance = stance _unit;
    PROFILE_STOP(reads)
    PROFILE_START(build)
    #ifdef CAPTURE_PROFILE
    private _fields =
    #endif
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _velocity select 0, _velocity select 1, _velocity select 2, _animation, _stance, _aim select 0, _aim select 1, _aim select 2, _late]
    #ifdef CAPTURE_PROFILE
    ;
    PROFILE_STOP(build)
    _fields
    #endif
} else {
    private _up = vectorUp _unit;
    PROFILE_STOP(reads)
    PROFILE_START(build)
    #ifdef CAPTURE_PROFILE
    private _fields =
    #endif
    [_id, _position select 0, _position select 1, _position select 2, _direction select 0, _direction select 1, _direction select 2, _up select 0, _up select 1, _up select 2, _velocity select 0, _velocity select 1, _velocity select 2, _late]
    #ifdef CAPTURE_PROFILE
    ;
    PROFILE_STOP(build)
    _fields
    #endif
};
