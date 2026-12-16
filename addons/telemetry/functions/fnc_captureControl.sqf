#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 28 when the local player starts or stops controlling a UAV. Idle is mode 0 with no target, so a respawn does not change it.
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
private _target = "";
if (!isNull _uav) then {
    private _control = UAVControl _uav;
    private _index = 0;
    while {_index < count _control} do {
        if ((_control select _index) isEqualTo player) then {
            private _role = _control param [_index + 1, ""];
            if (_role isEqualTo "DRIVER") then {_mode = 2; _target = netId _uav};
            if (_role isEqualTo "GUNNER") then {_mode = 3; _target = netId _uav};
        };
        _index = _index + 2;
    };
};
private _state = [_mode, _target];
private _previous = GVAR(controlState);
if (_state isEqualTo _previous) exitWith {};
GVAR(controlState) = _state;
[28, [netId player, [_target, _previous select 1] select (_mode isEqualTo 0), _mode], GVAR(captureFrameStamp)] call FUNC(eventEmit);
