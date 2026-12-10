#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Show a missing-extension hint to a logged-in admin or Zeus.

    Parameter(s):
        0: Message <STRING>

    Return Value:
        None

    Example:
        ["Missing collector extension: Name (uid)"] call uksf_collector_fnc_alertHint
*/
params [["_message", "", [""]]];

if (!hasInterface || {_message isEqualTo ""}) exitWith {};
private _zeus = !isNull (getAssignedCuratorLogic player);
if (IS_ADMIN_LOGGED || {_zeus}) then {
    hint _message;
};
