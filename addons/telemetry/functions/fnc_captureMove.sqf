#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Move a tracked object between sample rings without rewriting its identity.
    Parameter(s):
        0: Object <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureMove
*/
params ["_unit"];
if !(_unit getVariable [QGVAR(captureTracked), false]) exitWith {};
{
    private _entries = _x select 0;
    private _index = _entries findIf {_x select 0 isEqualTo _unit};
    if (_index >= 0) then {_entries deleteAt _index};
} forEach GVAR(captureRings);
private _ring = 0;
if (_unit isKindOf "CAManBase") then {
    _ring = [2, 1] select (isNull objectParent _unit);
};
(GVAR(captureRings) select _ring select 0) pushBack [_unit, diag_tickTime, -1, "", -1, []];
