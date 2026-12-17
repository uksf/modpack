#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one refuel row for each nozzle with no tick for the given time, stamped at its last tick, and forget it. Stops the check when no refuel is left.
    Parameter(s):
        0: Seconds since the last tick, 0 ends every refuel <NUMBER>
    Return Value:
        None
    Example:
        [0] call uksf_telemetry_fnc_captureRefuelEnd
*/
params ["_idle"];
COST_START
{
    _y params ["_source", "_sink", "_user", "_litres", "_last", "_stamp"];
    if (diag_tickTime - _last >= _idle) then {
        [46, [netId _source, typeOf _source, netId _sink, ["", netId _user] select !isNull _user, round (_litres * 100) / 100], _stamp] call FUNC(eventEmit);
        GVAR(refuels) deleteAt _x;
    };
} forEach +GVAR(refuels);
if (count GVAR(refuels) == 0 && {GVAR(refuelHandler) >= 0}) then {
    [GVAR(refuelHandler)] call CBA_fnc_removePerFrameHandler;
    GVAR(refuelHandler) = -1;
};
COST_END("logistics")
