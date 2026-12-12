#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Opens join-to-play once persistence has finished nested cargo, unless
        a terminal request has already closed admission.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] call uksf_lifecycle_fnc_loaded
*/

if (!isServer) exitWith {
    [QGVAR(loaded)] call CBA_fnc_serverEvent;
};
if (GVAR(phase) isNotEqualTo "") exitWith {};
GVAR(admitting) = true;
diag_log text "[LC] loaded";
