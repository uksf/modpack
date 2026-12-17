#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one refuel row when its nozzle is gone, its sink is dead, or the nozzle is not connected or not refuelling, and read the player again when the nozzle still exists. A nozzle that is still connected and refuelling is left until the idle fallback, which is longer than one ACE tick, so a late tick is not split into a second row. Zero writes every open refuel: turning the area off and stopping capture both pass zero. Stops the check when no refuel is left.
    Parameter(s):
        0: Idle seconds before a still-running nozzle is written, 0 writes every refuel <NUMBER>
    Return Value:
        None
    Example:
        [0] call uksf_telemetry_fnc_captureRefuelEnd
*/
params ["_idle"];
COST_START
{
    _y params ["_source", "_sink", "_user", "_litres", "_last", "_stamp", "_nozzle"];
    private _flush = _idle <= 0;
    private _gone = isNull _nozzle || {!alive _sink};
    private _running = !_gone && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
    if (_flush || {!_running} || {diag_tickTime - _last >= _idle}) then {
        if (!isNull _nozzle) then {
            private _shared = _nozzle getVariable ["ace_refuel_user", objNull];
            if (!isNull _shared) then {
                _user = _shared;
            } else {
                private _started = _nozzle getVariable [QGVAR(refuelUser), objNull];
                if (!isNull _started) then {_user = _started};
            };
        };
        [46, [netId _source, typeOf _source, netId _sink, ["", netId _user] select !isNull _user, round (_litres * 100) / 100], _stamp] call FUNC(eventEmit);
        GVAR(refuels) deleteAt _x;
    };
} forEach +GVAR(refuels);
if (count GVAR(refuels) == 0 && {GVAR(refuelHandler) >= 0}) then {
    [GVAR(refuelHandler)] call CBA_fnc_removePerFrameHandler;
    GVAR(refuelHandler) = -1;
};
COST_END("logistics")
