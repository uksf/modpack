#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Raises one lifecycle message on the local message event. The kind
        is goal, phase, participant or producer. Every message carries the
        run id and the next sequence number of this run.

    Parameter(s):
        0: Kind <STRING>
        1: Fields, [[name, value], ...] <ARRAY>

    Return Value:
        None

    Example:
        ["phase", [["goal", "shutdown"], ["phase", "close"]]] call uksf_lifecycle_fnc_report
*/
params ["_kind", "_fields"];

if (!isServer) exitWith {};

GVAR(reportSequence) = GVAR(reportSequence) + 1;
private _data = createHashMapFromArray ([["run", GVAR(runId)], ["seq", GVAR(reportSequence)]] + _fields);
private _type = format ["lifecycle_%1", _kind];
[QGVAR(message), [_type, _data]] call CBA_fnc_localEvent;
INFO_3("event %1 %2 %3",_type,GVAR(reportSequence),_fields);
