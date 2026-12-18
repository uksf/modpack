#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one refuel row when its nozzle is gone, its sink is dead, or the nozzle is not connected or not refuelling, and read the player again when the nozzle still exists. A nozzle that is still connected and refuelling stays open, so a late tick remains in the same row. A second write for the same source and sink in one check is dropped, as is a row with no fuel, so fuel already counted is not written again. Zero writes every open refuel that moved fuel: turning the area off and stopping capture both pass zero. Stops the check when no refuel is left.
    Parameter(s):
        0: 0 writes every open refuel; any other value writes only a nozzle that has stopped <NUMBER>
    Return Value:
        None
    Example:
        [0] call uksf_telemetry_fnc_captureRefuelEnd
*/
params ["_idle"];
COST_START
private _written = createHashMap;
{
    _y params ["_source", "_sink", "_user", "_litres", "_last", "_stamp", "_nozzle"];
    private _flush = _idle <= 0;
    private _gone = isNull _nozzle || {!alive _sink};
    private _running = !_gone && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
    if (_flush || {!_running}) then {
        if (!isNull _nozzle) then {
            private _shared = _nozzle getVariable ["ace_refuel_user", objNull];
            if (!isNull _shared) then {
                _user = _shared;
            } else {
                private _started = _nozzle getVariable [QGVAR(refuelUser), objNull];
                if (!isNull _started) then {_user = _started};
            };
        };
        private _pair = (netId _source) + "|" + (netId _sink);
        private _reported = round (_litres * 100) / 100;
        private _closed = !isNull _nozzle && {_nozzle getVariable [QGVAR(refuelClosed), false]};
        GVAR(refuels) deleteAt _x;
        if (_reported > 0 && {!(_pair in _written)} && {!_closed}) then {
            _written set [_pair, true];
            if (!isNull _nozzle) then {_nozzle setVariable [QGVAR(refuelClosed), true]};
            [46, [netId _source, typeOf _source, netId _sink, ["", netId _user] select !isNull _user, _reported], _stamp] call FUNC(eventEmit);
        };
    };
} forEach +GVAR(refuels);
if (count GVAR(refuels) == 0 && {GVAR(refuelHandler) >= 0}) then {
    [GVAR(refuelHandler)] call CBA_fnc_removePerFrameHandler;
    GVAR(refuelHandler) = -1;
};
COST_END("logistics")
