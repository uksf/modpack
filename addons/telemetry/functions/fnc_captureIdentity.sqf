#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 14 when this producer first tracks an object or its identity tuple changes.
    Parameter(s):
        0: Object <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureIdentity
*/
params ["_unit"];
if (!local _unit || {isNull _unit}) exitWith {};
private _group = group _unit;
private _groupId = if (isNull _group) then {""} else {groupId _group};
private _person = _unit isKindOf "CAManBase";
private _tuple = [
    typeOf _unit,
    str side _unit,
    _groupId,
    if (_person) then {name _unit} else {""},
    if (_person) then {getPlayerUID _unit} else {""},
    if (_person) then {roleDescription _unit} else {""},
    [0, 1] select (captive _unit)
];
if (_tuple isEqualTo (_unit getVariable [QGVAR(identity), []])) exitWith {};
_unit setVariable [QGVAR(identity), _tuple];
[14, [netId _unit] + _tuple] call FUNC(eventEmit);
[typeOf _unit, "CfgVehicles"] call FUNC(captureClass);
