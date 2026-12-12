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
if (isNil QGVAR(controlSeen)) then {
    GVAR(controlSeen) = true;
    GVAR(controlState) = _state;
    if (_mode > 0) then {
        [28, [netId player, netId _target, _mode]] call FUNC(eventEmit);
    };
};
private _previous = missionNamespace getVariable [QGVAR(controlState), []];
if (_state isEqualTo _previous) exitWith {};
GVAR(controlState) = _state;
private _controlledId = if (_mode isEqualTo 0 && {count _previous == 2}) then {_previous select 1} else {netId _target};
[28, [netId player, _controlledId, _mode]] call FUNC(eventEmit);
