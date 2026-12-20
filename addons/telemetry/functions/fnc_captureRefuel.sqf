#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Add one ACE refuel tick to the open total for this nozzle and sink. Litres are the tick amount when it is not negative. A negative amount is the fill or empty tick: the litres are the requested rate for one second plus that amount, clamped at 0. A zero tick counts as 0. The tick that fills the sink, or that empties the source, can be wrong by up to one tick of flow. The rate is ace_refuel_cargoRate for a container, otherwise ace_refuel_flowRate times ace_refuel_rate when the sink defines a flow rate, otherwise ace_refuel_rate. The open entry is keyed by nozzle and sink. Source net id, source class and sink net id are frozen when it is created. The player is ace_refuel_user on the nozzle when that is set, otherwise the local player on a machine with an interface, otherwise an empty string. An empty player takes the first known player. A change between two known players writes the open litres for the old player first. The first tick starts the one-second check.

    Parameter(s):
        0: Fuel source <OBJECT>
        1: Refuelled vehicle or container <OBJECT>
        2: Litres reported by this tick <NUMBER>
        3: Refuelling a container <BOOL>
        4: Nozzle <OBJECT>

    Return Value:
        None

    Example:
        [_truck, _car, 0.5, false, _nozzle] call uksf_telemetry_fnc_captureRefuel
*/
params ["_source", "_sink", "_addedFuel", "_container", "_nozzle"];
COST_START
private _litres = _addedFuel;
if (_addedFuel < 0) then {
    private _rate = ace_refuel_rate;
    if (_container) then {
        _rate = ace_refuel_cargoRate;
    } else {
        private _flow = configOf _sink >> "ace_refuel_flowRate";
        if (isNumber _flow) then {_rate = getNumber _flow * ace_refuel_rate};
    };
    _litres = (_rate + _addedFuel) max 0;
};
private _user = objNull;
if (!isNull _nozzle) then {_user = _nozzle getVariable ["ace_refuel_user", objNull]};
if (isNull _user && {hasInterface}) then {_user = player};
private _player = if (isNull _user) then {""} else {netId _user};
private _key = netId _nozzle + "|" + netId _sink;
private _entry = GVAR(refuels) getOrDefault [_key, []];
if (_entry isEqualTo []) then {
    _entry = [netId _source, typeOf _source, netId _sink, _player, 0, diag_tickTime, _nozzle, _sink, diag_tickTime];
    GVAR(refuels) set [_key, _entry];
    if (GVAR(refuelHandler) < 0) then {
        GVAR(refuelHandler) = [{[3] call FUNC(captureRefuelEnd)}, 1] call CBA_fnc_addPerFrameHandler;
    };
} else {
    private _frozen = _entry select 3;
    if (_player isNotEqualTo "" && {_player isNotEqualTo _frozen}) then {
        if (_frozen isEqualTo "") then {
            _entry set [3, _player];
        } else {
            private _open = _entry select 4;
            private _reported = round (_open * 100) / 100;
            if (_reported > 0) then {
                [46, [_entry select 0, _entry select 1, _entry select 2, _frozen, _reported]] call FUNC(eventEmit);
            };
            _entry set [4, 0];
            _entry set [3, _player];
            _entry set [8, diag_tickTime];
        };
    };
};
_entry set [4, (_entry select 4) + _litres];
_entry set [5, diag_tickTime];
COST_END("logistics")
