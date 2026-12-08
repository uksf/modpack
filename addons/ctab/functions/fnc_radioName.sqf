#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Returns the display name of the radio type of an ACRE radio ID.

    Parameter(s):
        0: Radio ID <STRING>

    Return Value:
        Display name <STRING>

    Example:
        ["acre_prc152_id_1"] call uksf_ctab_fnc_radioName
*/
params ["_radioId"];

getText (configFile >> "CfgWeapons" >> ([_radioId] call acre_api_fnc_getBaseRadio) >> "displayName")
