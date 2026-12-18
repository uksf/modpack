#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sends one advisory lifecycle report to the API as the event
        lifecycle_goal, lifecycle_phase or lifecycle_producer. Every report
        carries the lifecycle run id and the next report sequence number of
        this run, so the API can order reports and drop duplicates and
        reports of an older run. A goal report carries the accepted goal. A
        phase report carries the phase entered and the goal at entry. A
        producer report carries the producer id and its role when capture
        opens, its seal word when it seals, fails or times out, or departed
        when its connection leaves.

    Parameter(s):
        0: Kind, "goal", "phase" or "producer" <STRING>
        1: Report fields, [[name, value], ...] <ARRAY>

    Return Value:
        None

    Example:
        ["phase", [["goal", "shutdown"], ["phase", "drain"]]] call uksf_lifecycle_fnc_report
*/
params ["_kind", "_fields"];

if (!isServer) exitWith {};

GVAR(reportSequence) = GVAR(reportSequence) + 1;
private _data = createHashMapFromArray ([["run", GVAR(runId)], ["seq", GVAR(reportSequence)]] + _fields);
[format ["lifecycle_%1", _kind], _data] call EFUNC(api,sendEvent);
INFO_3("event lifecycle_%1 %2 %3",_kind,GVAR(reportSequence),_fields);
