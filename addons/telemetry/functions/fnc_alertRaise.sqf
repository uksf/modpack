#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Record a missing telemetry extension, or an unresolved spool path, in the server log once per producer, and hint it to every logged-in admin and Zeus.

    Parameter(s):
        0: Player name <STRING>
        1: Player uid <STRING>
        2: Producer id <NUMBER>
        3: Reason, empty for a missing extension <STRING>

    Return Value:
        None

    Example:
        ["Name", "uid", 2] call uksf_telemetry_fnc_alertRaise
        ["Name", "uid", 2, "Telemetry spool path unresolved"] call uksf_telemetry_fnc_alertRaise
*/
params [["_name", "", [""]], ["_uid", "", [""]], ["_producerId", 0, [0]], ["_reason", "", [""]]];

if (_producerId in GVAR(alertedProducers)) exitWith {};
GVAR(alertedProducers) pushBack _producerId;

private _line = format ["Missing extension: %1 (%2) producer %3", _name, _uid, _producerId];
private _hint = format ["Missing telemetry extension: %1 (%2)", _name, _uid];
if (_reason isNotEqualTo "") then {
    _line = format ["%1: %2 (%3) producer %4", _reason, _name, _uid, _producerId];
    _hint = format ["%1: %2 (%3)", _reason, _name, _uid];
};
diag_log text format ["[UKSF telemetry] %1", _line];

[QGVAR(alertHint), [_hint]] call CBA_fnc_globalEvent;
