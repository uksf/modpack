#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Returns the value of the selected entry of a combo made by createCombo, or the first value if no entry is selected.

    Parameter(s):
        0: Combo control <CONTROL>

    Return Value:
        Selected value <ANY>

    Example:
        [_combo] call uksf_ctab_fnc_comboValue
*/
params ["_combo"];

(_combo getVariable QGVAR(values)) select (0 max lbCurSel _combo)
