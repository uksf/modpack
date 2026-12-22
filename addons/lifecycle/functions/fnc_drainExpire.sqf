#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Marks every frozen producer without a result as timed out and reports
        that seal word.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_lifecycle_fnc_drainExpire
*/

{
    if !(_x in GVAR(results)) then {
        GVAR(results) set [_x, "timeout"];
        ["producer", [["id", _x], ["seal", "timeout"]]] call FUNC(report);
        WARNING_1("seal %1 timeout",_x);
    };
} forEach GVAR(producerOwners);
GVAR(waiting) = createHashMap;
