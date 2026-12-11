#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 33 when a vehicle's fuel, engine or damage changes, checked every ten seconds.
    Parameter(s):
        0: Vehicle <OBJECT>
        1: Time <NUMBER>
    Return Value:
        None
    Example:
        [_vehicle, diag_tickTime] call uksf_telemetry_fnc_captureStatus
*/
params ["_unit", "_now"];
if (_unit isKindOf "CAManBase") exitWith {};
if (_now < (_unit getVariable [QGVAR(statusDue), 0])) exitWith {};
_unit setVariable [QGVAR(statusDue), _now + 10];
private _fuel = fuel _unit;
private _engine = [0, 1] select (isEngineOn _unit);
private _damage = damage _unit;
private _last = _unit getVariable [QGVAR(status), []];
private _changed = _last isEqualTo [];
if (!_changed) then {
    _changed = abs (_fuel - (_last select 0)) >= 0.005 || {_engine isNotEqualTo (_last select 1)} || {abs (_damage - (_last select 2)) >= 0.005};
};
if (!_changed) exitWith {};
_unit setVariable [QGVAR(status), [_fuel, _engine, _damage]];
[33, [netId _unit, _fuel, _engine, _damage]] call FUNC(eventEmit);
