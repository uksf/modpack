#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Returns the selected recipients of a recipient list that can still receive a cTab message.
        A recipient must still be a player on a friendly side with a cTab leader device, the same check cTab uses to fill the list.

    Parameter(s):
        0: Recipient list box <CONTROL>

    Return Value:
        Recipients <ARRAY>

    Example:
        [_list] call uksf_ctab_fnc_recipientsSelected
*/
params ["_list"];

private _sides = call cTab_fnc_getPlayerSides;
([_list] call ctab_messaging_fnc_getSelectedRecipients) select {
    isPlayer _x && {side _x in _sides} && {[_x, ctab_core_leaderDevices] call cTab_fnc_checkGear}
}
