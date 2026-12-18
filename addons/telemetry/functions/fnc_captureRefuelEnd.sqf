#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a kind 46 row for each open nozzle and sink when its raw litres are above 0 and any of these is true: this call is a flush (argument 0); the nozzle is gone, the sink is dead, or the nozzle is not connected or not refuelling; 30 seconds have passed since the entry's last row. The row is the litres that player moved since the previous row, rounded to 2 decimal places, including a positive amount that rounds to 0. A still-live entry is kept with its litres reset to 0. An entry that is not live, or has had no tick for 10 seconds, is deleted after its litres are written. A flush then clears every entry, the [sink, level] pair on every nozzle in the nozzle list, and the counted cargo on every sink in the sink list, so fuel moved while capture is off is not counted later. Any argument other than 0 only runs the check. The check stops when no entry is left.
    Parameter(s):
        0: 0 flushes every open refuel and clears baselines; any other value only runs the check <NUMBER>
    Return Value:
        None
    Example:
        [0] call uksf_telemetry_fnc_captureRefuelEnd
*/
params ["_idle"];
COST_START
private _flush = _idle isEqualTo 0;
private _now = diag_tickTime;
{
    _y params ["_source", "_sink", "_user", "_litres", "_lastTick", "_stamp", "_nozzle", "_level", "_lastRow"];
    private _gone = isNull _nozzle || {!alive _sink};
    private _live = !_gone && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
    private _stale = _now - _lastTick >= 10;
    private _due = _now - _lastRow >= 30;
    private _drop = _flush || {!_live} || {_stale};
    if (_litres > 0 && {_flush || {!_live} || {_due} || {_stale}}) then {
        private _reported = round (_litres * 100) / 100;
        [46, [netId _source, typeOf _source, netId _sink, ["", netId _user] select !isNull _user, _reported], _stamp] call FUNC(eventEmit);
        _y set [3, 0];
        _y set [8, _now];
    };
    if (_drop) then {GVAR(refuels) deleteAt _x};
} forEach +GVAR(refuels);
if (_flush) then {
    GVAR(refuels) = createHashMap;
    {
        if (!isNull _x) then {_x setVariable [QGVAR(refuelLevel), nil]};
    } forEach GVAR(refuelNozzles);
    {
        if (!isNull _x) then {_x setVariable [QGVAR(refuelCounted), nil]};
    } forEach GVAR(refuelSinks);
    GVAR(refuelSinks) = [];
};
if (count GVAR(refuels) == 0 && {GVAR(refuelHandler) >= 0}) then {
    [GVAR(refuelHandler)] call CBA_fnc_removePerFrameHandler;
    GVAR(refuelHandler) = -1;
};
COST_END("logistics")
