#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 9 when a mounted unit's vehicle, role or turret path changes. The seat comes from unitTurret: [-1] is the driver, [] is cargo, any other path is a turret.
    Parameter(s):
        0: Unit <OBJECT>
        1: UTC stamp <ARRAY> (Optional)
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureSeat
*/
params ["_unit", ["_stamp", []]];
private _vehicle = objectParent _unit;
if (isNull _vehicle) exitWith {};
private _path = _vehicle unitTurret _unit;
private _role = "turret";
if (_path isEqualTo [-1]) then {_role = "driver"};
if (_path isEqualTo []) then {_role = "cargo"};
private _seat = [netId _vehicle, _role, _path];
if (_seat isEqualTo (_unit getVariable [QGVAR(seat), []])) exitWith {};
_unit setVariable [QGVAR(seat), _seat];
[9, [netId _unit, netId _vehicle, _role, _path], _stamp] call FUNC(eventEmit);
