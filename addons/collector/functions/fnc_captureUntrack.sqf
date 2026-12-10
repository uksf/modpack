#include "\u\uksf\addons\collector\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Remove an entity from its ring and detach owner-local handlers.
    Parameter(s):
        0: Entity <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_collector_fnc_captureUntrack
*/
params ["_unit"];
{
    private _entries = _x select 0;
    private _index = _entries findIf {(_x select 0) isEqualTo _unit};
    if (_index >= 0) then {_entries deleteAt _index};
} forEach GVAR(captureRings);
if (isNull _unit) exitWith {};
{_x params ["_event", "_handler"]; _unit removeEventHandler [_event, _handler]} forEach (_unit getVariable [QGVAR(captureHandlers), []]);
_unit setVariable [QGVAR(captureHandlers), []];
_unit setVariable [QGVAR(captureTracked), false];
