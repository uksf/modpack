#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Loads all saved data.
        The deferred object load stops when the lifecycle generation has changed.

    Parameter(s):
        0: Lifecycle generation the load started in <NUMBER>

    Return Value:
        None

    Example:
        [_generation] call uksf_persistence_fnc_loadAllData
*/
params ["_generation"];

{
    _x params ["_id", "_function"];

    private _data = GVAR(dataNamespace) getVariable [_id, []];
    [_data] call _function;
} forEach GVAR(deserializers);

[{
    params ["_generation"];
    if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
    [[], 0, _generation] call FUNC(loadAllObjectData);
}, [_generation]] call CBA_fnc_execNextFrame;
