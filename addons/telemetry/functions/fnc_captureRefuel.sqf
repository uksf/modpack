#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Add one ACE refuel tick to the running total for its nozzle on the machine that runs the ACE refuel loop. Litres are the fuel that fitted: the change in the vehicle tank or container since the previous tick, or the tick amount when that change is not available and the tick amount is not negative. The counted level is kept on the nozzle, so a later row starts from fuel already written. The player is the latest non-null of the nozzle user ACE shares and the unit that started the refuel on this machine, read on every tick. The first tick of a nozzle that is connected and refuelling starts a check that writes the total when the nozzle stops. A tick after that row is written, for a nozzle that is no longer refuelling, does not open another row.
    Parameter(s):
        0: Fuel source <OBJECT>
        1: Refuelled vehicle or container <OBJECT>
        2: Litres reported by this tick <NUMBER>
        3: Refuelling a container <BOOL>
        4: Nozzle, or the jerry can itself <OBJECT>
    Return Value:
        None
    Example:
        [_truck, _car, 0.5, false, _nozzle] call uksf_telemetry_fnc_captureRefuel
*/
params ["_source", "_sink", "_litres", "_container", "_nozzle"];
COST_START
private _key = hashValue _nozzle;
private _entry = GVAR(refuels) getOrDefault [_key, []];
private _live = !isNull _nozzle && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
if (_entry isEqualTo [] && {!_live}) exitWith {
    COST_END("logistics")
};
if (_live) then {_nozzle setVariable [QGVAR(refuelClosed), false]};
if (_entry isEqualTo []) then {
    _entry = [_source, _sink, objNull, 0, 0, [], _nozzle, -1, -1];
    GVAR(refuels) set [_key, _entry];
    if (GVAR(refuelHandler) < 0) then {
        GVAR(refuelHandler) = [{[3] call FUNC(captureRefuelEnd)}, 1] call CBA_fnc_addPerFrameHandler;
    };
};
private _user = _entry select 2;
if (!isNull _nozzle) then {
    private _shared = _nozzle getVariable ["ace_refuel_user", objNull];
    if (!isNull _shared) then {
        _user = _shared;
    } else {
        private _started = _nozzle getVariable [QGVAR(refuelUser), objNull];
        if (!isNull _started) then {_user = _started};
    };
};
_entry set [2, _user];
private _added = -1;
if (_container) then {
    private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
    private _lastCargo = _entry select 8;
    if (_lastCargo < 0 && {!isNull _nozzle}) then {_lastCargo = _nozzle getVariable [QGVAR(refuelCargo), -1]};
    if (!isNil "_cargo" && {_lastCargo >= 0}) then {_added = _cargo - _lastCargo};
    if (!isNil "_cargo") then {
        _entry set [8, _cargo];
        if (!isNull _nozzle) then {_nozzle setVariable [QGVAR(refuelCargo), _cargo]};
    };
} else {
    private _ratio = _nozzle getVariable ["ace_refuel_tempFuel", nil];
    private _lastRatio = _entry select 7;
    if (_lastRatio < 0 && {!isNull _nozzle}) then {_lastRatio = _nozzle getVariable [QGVAR(refuelRatio), -1]};
    if (!isNil "_ratio" && {_lastRatio >= 0}) then {
        private _capacity = getNumber (configOf _sink >> "ace_refuel_fuelCapacity");
        if (_capacity == 0) then {_capacity = getNumber (configOf _sink >> "fuelCapacity")};
        if (_capacity > 0) then {_added = (_ratio - _lastRatio) * _capacity};
    };
    if (!isNil "_ratio") then {
        _entry set [7, _ratio];
        if (!isNull _nozzle) then {_nozzle setVariable [QGVAR(refuelRatio), _ratio]};
    };
};
if (_added < 0) then {_added = _litres max 0} else {_added = _added max 0};
_entry set [3, (_entry select 3) + _added];
_entry set [4, diag_tickTime];
_entry set [5, call FUNC(captureStamp)];
COST_END("logistics")
