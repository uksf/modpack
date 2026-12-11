#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Record a missing telemetry extension for Tim and the logged-in staff.

    Parameter(s):
        0: Player name <STRING>
        1: Player uid <STRING>
        2: Producer id <NUMBER>

    Return Value:
        None

    Example:
        ["Name", "uid", 2] call uksf_telemetry_fnc_alertRaise
*/
params [["_name", "", [""]], ["_uid", "", [""]], ["_producerId", 0, [0]]];

if (_producerId in GVAR(alertedProducers)) exitWith {};
GVAR(alertedProducers) pushBack _producerId;

diag_log text format ["[uksf_telemetry] Missing extension: %1 (%2) producer %3", _name, _uid, _producerId];

[QGVAR(alertHint), [format ["Missing telemetry extension: %1 (%2)", _name, _uid]]] call CBA_fnc_globalEvent;
