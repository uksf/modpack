#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Tell the server that this machine has no telemetry extension.

    Parameter(s):
        0: Producer id <NUMBER>

    Return Value:
        None

    Example:
        [2] call uksf_telemetry_fnc_alertMissing
*/
params [["_producerId", 0, [0]]];

if (GVAR(reportedProducers) getOrDefault [_producerId, false]) exitWith {};
GVAR(reportedProducers) set [_producerId, true];
[QGVAR(extensionMissing), [profileName, getPlayerUID player, _producerId]] call CBA_fnc_serverEvent;
