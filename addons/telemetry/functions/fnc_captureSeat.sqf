#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 9 when a mounted unit's vehicle, role or turret path changes.
    Parameter(s):
        0: Unit <OBJECT>
    Return Value:
        Seat tuple <ARRAY>
    Example:
        [player] call uksf_telemetry_fnc_captureSeat
*/
params ["_unit"];
private _vehicle = objectParent _unit;
if (isNull _vehicle) exitWith {[]};
private _assigned = assignedVehicleRole _unit;
private _role = _assigned param [0, ""];
private _path = if (_role isEqualTo "driver") then {[-1]} else {_assigned param [1, []]};
if (_role isEqualTo "gunner" || {_role isEqualTo "commander"}) then {_role = "turret"};
private _seat = [netId _vehicle, _role, _path];
if (_seat isEqualTo (_unit getVariable [QGVAR(seat), []])) exitWith {_seat};
_unit setVariable [QGVAR(seat), _seat];
[9, [netId _unit, netId _vehicle, _role, _path]] call FUNC(eventEmit);
_seat
