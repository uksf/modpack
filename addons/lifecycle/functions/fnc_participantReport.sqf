#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one participant report for the current phase. working is
        progress and can be replaced. done and failed are terminal, and the
        first terminal result wins. A report for another phase, or after a
        terminal result, is history.

    Parameter(s):
        0: Participant name <STRING>
        1: Phase <STRING>
        2: Result, working, done or failed <STRING>
        3: Detail <STRING> (Optional)

    Return Value:
        None

    Example:
        ["store", "capture", "working", ""] call uksf_lifecycle_fnc_participantReport
*/
params ["_name", "_phase", "_result", ["_detail", ""]];

if !(_name in GVAR(participants)) exitWith {
    WARNING_3("report unregistered %1 %2 %3",_name,_phase,_result);
};
private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
private _known = (_bucket getOrDefault [_name, []]) param [0, ""];
if (_phase isNotEqualTo GVAR(phase) || {_known in ["done", "failed"]}) exitWith {
    WARNING_3("report late %1 %2 %3",_name,_phase,_result);
};
_bucket set [_name, [_result, _detail]];
GVAR(reports) set [_phase, _bucket];
if (_result isEqualTo "failed" && {_detail isEqualTo "timeout"}) then {
    WARNING_4("report %1 %2 %3 %4",_name,_phase,_result,_detail);
} else {
    INFO_4("report %1 %2 %3 %4",_name,_phase,_result,_detail);
};
["participant", [["name", _name], ["phase", _phase], ["result", _result], ["detail", _detail]]] call FUNC(report);
