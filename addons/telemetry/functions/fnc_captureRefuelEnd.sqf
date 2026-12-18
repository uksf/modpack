#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Write a kind 46 row for each open nozzle and sink when its litres round to more than 0 and any of these is true: this call is a flush (argument 0); the nozzle is gone, the sink is dead, or the nozzle is not connected or not refuelling; 30 seconds have passed since the entry's last row; 5 seconds have passed with no tick. The row is source net id, source class, sink net id, player net id, and litres rounded to 2 decimal places. The litres are claimed before the row is emitted, so a later check cannot emit them again. A check that is already writing returns without another write. A live entry that had a tick within 5 seconds keeps the rounding remainder so later rows still add up, and is not deleted. Any other entry is deleted after the write. The check stops when no entry is left.

    Parameter(s):
        0: 0 flushes every open refuel; any other value only runs the check <NUMBER>

    Return Value:
        None

    Example:
        [0] call uksf_telemetry_fnc_captureRefuelEnd
*/
params ["_idle"];
COST_START
if (!isNil QGVAR(refuelEndActive) && {GVAR(refuelEndActive)}) exitWith {
    COST_END("logistics")
};
GVAR(refuelEndActive) = true;
private _flush = _idle isEqualTo 0;
private _now = diag_tickTime;
{
    _y params ["_sourceId", "_sourceClass", "_sinkId", "_playerId", "_litres", "_lastTick", "_nozzle", "_sink", "_lastRow"];
    private _gone = isNull _nozzle || {!alive _sink};
    private _live = !_gone && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
    private _stale = _now - _lastTick >= 5;
    private _due = _now - _lastRow >= 30;
    if (_flush || {!_live} || {_due} || {_stale}) then {
        private _reported = round (_litres * 100) / 100;
        if (_reported > 0) then {
            _y set [4, _litres - _reported];
            _y set [8, _now];
            GVAR(refuels) set [_x, _y];
            [46, [_sourceId, _sourceClass, _sinkId, _playerId, _reported]] call FUNC(eventEmit);
        };
    };
    if (!_live || {_stale}) then {GVAR(refuels) deleteAt _x};
} forEach +GVAR(refuels);
if (count GVAR(refuels) == 0 && {GVAR(refuelHandler) >= 0}) then {
    [GVAR(refuelHandler)] call CBA_fnc_removePerFrameHandler;
    GVAR(refuelHandler) = -1;
};
GVAR(refuelEndActive) = false;
COST_END("logistics")
