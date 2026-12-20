#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Cleanup toggle context action

    Parameter(s):
        0: Action Parameters

    Return Value:
        None

    Example:
        [_selectedObjects, _selectedGroups] call uksf_zeus_fnc_contextCleanup
*/
params ["", "_selectedObjects", "_selectedGroups"];

if (_selectedGroups isNotEqualTo []) then {
    _selectedGroups apply {_selectedObjects append (units _x)};
};

if (_selectedObjects isEqualTo []) exitWith {};

private _state = [_selectedObjects, {!(_x getVariable [QEGVAR(cleanup,excluded), false])}] call EFUNC(common,arrayAny);
[QEGVAR(cleanup,setCleanupState), [_selectedObjects, _state]] call CBA_fnc_serverEvent;
