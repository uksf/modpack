#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Tell the server that this machine has no telemetry extension, or that its spool path could not be resolved.

    Parameter(s):
        0: Producer id <NUMBER>
        1: Reason, empty for a missing extension <STRING>

    Return Value:
        None

    Example:
        [2] call uksf_telemetry_fnc_alertMissing
        [2, "Telemetry spool path unresolved"] call uksf_telemetry_fnc_alertMissing
*/
params [["_producerId", 0, [0]], ["_reason", "", [""]]];

if (GVAR(reportedProducers) getOrDefault [_producerId, false]) exitWith {};
GVAR(reportedProducers) set [_producerId, true];
[QGVAR(extensionMissing), [profileName, getPlayerUID player, _producerId, _reason]] call CBA_fnc_serverEvent;
