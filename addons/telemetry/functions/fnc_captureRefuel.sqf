#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Add one ACE refuel tick to the running total for its nozzle on the machine that runs the ACE refuel loop: the server in current ACE, the connecting player's machine in older ACE. The player is the nozzle user ACE shares, or else the unit that started the refuel on this machine. The first tick of a refuel starts a 1 second check that writes the total once the ticks stop.
    Parameter(s):
        0: Fuel source <OBJECT>
        1: Refuelled vehicle or container <OBJECT>
        2: Litres moved in this tick <NUMBER>
        3: Refuelling a container <BOOL>
        4: Nozzle, or the jerry can itself <OBJECT>
    Return Value:
        None
    Example:
        [_truck, _car, 0.5, false, _nozzle] call uksf_telemetry_fnc_captureRefuel
*/
params ["_source", "_sink", "_litres", "", "_nozzle"];
COST_START
private _key = hashValue _nozzle;
private _entry = GVAR(refuels) getOrDefault [_key, []];
if (_entry isEqualTo []) then {
    _entry = [_source, _sink, _nozzle getVariable ["ace_refuel_user", _nozzle getVariable [QGVAR(refuelUser), objNull]], 0, 0, []];
    GVAR(refuels) set [_key, _entry];
    if (GVAR(refuelHandler) < 0) then {
        GVAR(refuelHandler) = [{[1] call FUNC(captureRefuelEnd)}, 1] call CBA_fnc_addPerFrameHandler;
    };
};
_entry set [3, (_entry select 3) + _litres];
_entry set [4, diag_tickTime];
_entry set [5, call FUNC(captureStamp)];
COST_END("logistics")
