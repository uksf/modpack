#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 28 when the local player starts or stops controlling a UAV.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureControl
*/
if (!hasInterface || {isNull player}) exitWith {};
private _uav = getConnectedUAV player;
private _mode = 0;
private _target = player;
if (!isNull _uav) then {
    private _control = UAVControl _uav;
    private _index = 0;
    while {_index < count _control} do {
        if ((_control select _index) isEqualTo player) then {
            private _role = _control param [_index + 1, ""];
            if (_role isEqualTo "DRIVER") then {_mode = 2; _target = _uav};
            if (_role isEqualTo "GUNNER") then {_mode = 3; _target = _uav};
        };
        _index = _index + 2;
    };
};
private _state = [_mode, netId _target];
if (_state isEqualTo (missionNamespace getVariable [QGVAR(controlState), []])) exitWith {};
if (_mode isEqualTo 0 && {isNil QGVAR(controlSeen)}) exitWith {GVAR(controlSeen) = true};
GVAR(controlSeen) = true;
GVAR(controlState) = _state;
[28, _state] call FUNC(eventEmit);
