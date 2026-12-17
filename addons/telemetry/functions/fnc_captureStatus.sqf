#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 33 when a vehicle's fuel, engine or damage changes, checked every ten seconds. The first check after the status area is turned on, or after this machine takes the vehicle, writes kind 33 even when nothing changed.
    Parameter(s):
        0: Vehicle <OBJECT>
        1: Time <NUMBER>
        2: UTC stamp <ARRAY> (Optional)
    Return Value:
        None
    Example:
        [_vehicle, diag_tickTime] call uksf_telemetry_fnc_captureStatus
*/
params ["_unit", "_now", ["_stamp", []]];
private _initial = (_unit getVariable [QGVAR(statusCheckedGeneration), -1]) != GVAR(statusGeneration);
if (!_initial && {_now < (_unit getVariable [QGVAR(statusChecked), -10]) + 10}) exitWith {};
_unit setVariable [QGVAR(statusChecked), _now];
_unit setVariable [QGVAR(statusCheckedGeneration), GVAR(statusGeneration)];
private _fuel = fuel _unit;
private _engine = parseNumber (isEngineOn _unit);
private _damage = damage _unit;
private _last = _unit getVariable [QGVAR(status), []];
private _changed = _initial || {_last isEqualTo []};
if (!_changed) then {
    _changed = abs (_fuel - (_last select 0)) >= 0.005 || {_engine isNotEqualTo (_last select 1)} || {abs (_damage - (_last select 2)) >= 0.005};
};
if (!_changed) exitWith {};
_unit setVariable [QGVAR(status), [_fuel, _engine, _damage]];
[33, [netId _unit, _fuel, _engine, _damage], _stamp] call FUNC(eventEmit);
