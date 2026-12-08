#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Selects the entry of a combo made by createCombo that has a value, or the first entry if no entry has it.
        Does nothing when that entry is already selected, so the combo code does not run again.

    Parameter(s):
        0: Combo control <CONTROL>
        1: Value to select <ANY>

    Return Value:
        Nothing

    Example:
        [_combo, 2] call uksf_ctab_fnc_comboSelect
*/
params ["_combo", "_value"];

if (isNull _combo) exitWith {};
private _index = 0 max ((_combo getVariable [QGVAR(values), []]) find _value);
if (lbCurSel _combo != _index) then {
    _combo lbSetCurSel _index;
};
