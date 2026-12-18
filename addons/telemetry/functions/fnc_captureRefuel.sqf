#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Add one ACE refuel tick to the open total for this nozzle and sink, on the machine that runs the ACE refuel loop. The open entry is keyed by nozzle and sink. A container's litres are the change in ace_refuel_currentFuelCargo since the last cargo counted for that sink, and that cargo is kept on the sink, so a second nozzle counts only the change since that cargo. A tank's litres are the change in that nozzle's ace_refuel_tempFuel times the sink's fuel capacity, against the entry's last ratio. tempFuel is per nozzle, so a second nozzle does not see the first nozzle's ratio. The tank's last counted ratio is kept on the nozzle as [sink, level], so an entry opened again for that sink continues from fuel already counted; a different sink ignores it. Only when the baseline does not exist, the tick amount is used, and a negative amount counts as 0. When the player changes while litres are open, the open litres are written for the old player before the new player continues. The first tick of a connected, refuelling nozzle starts the one-second check.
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
private _key = str (hashValue _nozzle) + "|" + str (hashValue _sink);
private _entry = GVAR(refuels) getOrDefault [_key, []];
private _live = !isNull _nozzle && {_nozzle getVariable ["ace_refuel_isConnected", false]} && {_nozzle getVariable ["ace_refuel_isRefueling", false]};
if (_entry isEqualTo [] && {!_live}) exitWith {
    COST_END("logistics")
};
if (_entry isEqualTo []) then {
    _entry = [_source, _sink, objNull, 0, diag_tickTime, call FUNC(captureStamp), _nozzle, -1, diag_tickTime];
    GVAR(refuels) set [_key, _entry];
    if (GVAR(refuelHandler) < 0) then {
        GVAR(refuelHandler) = [{[3] call FUNC(captureRefuelEnd)}, 1] call CBA_fnc_addPerFrameHandler;
    };
};
private _seen = objNull;
if (!isNull _nozzle) then {
    private _shared = _nozzle getVariable ["ace_refuel_user", objNull];
    if (!isNull _shared) then {
        _seen = _shared;
    } else {
        _seen = _nozzle getVariable [QGVAR(refuelUser), objNull];
    };
};
if (!isNull _seen && {_seen isNotEqualTo (_entry select 2)}) then {
    if ((_entry select 3) > 0) then {
        private _reported = round ((_entry select 3) * 100) / 100;
        [46, [netId _source, typeOf _source, netId _sink, ["", netId (_entry select 2)] select !isNull (_entry select 2), _reported], _entry select 5] call FUNC(eventEmit);
        _entry set [3, 0];
        _entry set [8, diag_tickTime];
    };
    _entry set [2, _seen];
};
private _added = -1;
if (_container) then {
    private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
    if (!isNil "_cargo") then {
        private _lastCargo = _sink getVariable [QGVAR(refuelCounted), -1];
        if (_lastCargo >= 0) then {_added = _cargo - _lastCargo};
        _sink setVariable [QGVAR(refuelCounted), _cargo];
        GVAR(refuelSinks) pushBackUnique _sink;
    };
} else {
    private _ratio = _nozzle getVariable ["ace_refuel_tempFuel", nil];
    private _last = _entry select 7;
    if (_last < 0 && {!isNull _nozzle}) then {
        private _pair = _nozzle getVariable [QGVAR(refuelLevel), []];
        if (_pair isEqualType [] && {count _pair >= 2} && {(_pair select 0) isEqualTo _sink}) then {_last = _pair select 1};
    };
    if (!isNil "_ratio" && {_last >= 0}) then {
        private _capacity = getNumber (configOf _sink >> "ace_refuel_fuelCapacity");
        if (_capacity == 0) then {_capacity = getNumber (configOf _sink >> "fuelCapacity")};
        if (_capacity > 0) then {_added = (_ratio - _last) * _capacity};
    };
    if (!isNil "_ratio") then {
        _entry set [7, _ratio];
        if (!isNull _nozzle) then {_nozzle setVariable [QGVAR(refuelLevel), [_sink, _ratio]]};
    };
};
if (_added < 0) then {_added = _litres max 0} else {_added = _added max 0};
_entry set [3, (_entry select 3) + _added];
_entry set [4, diag_tickTime];
_entry set [5, call FUNC(captureStamp)];
COST_END("logistics")
