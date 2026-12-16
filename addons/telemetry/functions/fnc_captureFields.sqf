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
PROFILE_START(reads)
private _position = getPosASL _unit;
private _direction = vectorDir _unit;
private _velocity = velocity _unit;
if (_id isEqualTo "") then {_id = netId _unit};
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
    [_id] + _position + _direction + _velocity + [_animation, _stance] + _aim + [_late]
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
    [_id] + _position + _direction + _up + _velocity + [_late]
    #ifdef CAPTURE_PROFILE
    ;
    PROFILE_STOP(build)
    _fields
    #endif
};
