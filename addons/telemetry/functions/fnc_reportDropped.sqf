#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Tell the server when this producer has dropped more telemetry rows since its last report, at most once every 10 seconds. The server logs a warning for each report.
    Parameter(s):
        0: Rows dropped since capture started <NUMBER>
    Return Value:
        None
    Example:
        [3] call uksf_telemetry_fnc_reportDropped
*/
params [["_total", 0, [0]]];
if (_total <= GVAR(droppedReported) || {diag_tickTime < GVAR(droppedReportNext)}) exitWith {};
private _source = if (hasInterface) then {profileName} else {GVAR(role)};
[QGVAR(rowsDropped), [GVAR(producerId), _source, _total - GVAR(droppedReported), _total]] call CBA_fnc_serverEvent;
GVAR(droppedReported) = _total;
GVAR(droppedReportNext) = diag_tickTime + 10;
