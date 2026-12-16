#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Put a watched entity in the pending set and on the 1 s adoption ring. A second call while the ring entry is still queued does not add another entry.
    Parameter(s):
        0: Entity <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_capturePend
*/
params ["_unit"];
GVAR(capturePending) set [_unit getVariable [QGVAR(captureWatchKey), -1], _unit];
if (_unit getVariable [QGVAR(capturePendingQueued), false]) exitWith {};
_unit setVariable [QGVAR(capturePendingQueued), true];
((GVAR(captureRings) select 4) select 0) pushBack [_unit, 0, -1];
