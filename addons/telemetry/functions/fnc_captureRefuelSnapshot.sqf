#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Take a fresh fuel baseline for every nozzle still refuelling, so the next tick counts only fuel moved after handlers are attached. A nozzle seen by a start or refuel event is included, as is any connected fuel nozzle or canister still marked refuelling.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_captureRefuelSnapshot
*/
private _nozzles = +GVAR(refuelNozzles);
{
    if (_x getVariable ["ace_refuel_isRefueling", false]) then {_nozzles pushBackUnique _x};
} forEach (entities [["ace_refuel_fuelNozzle", "Land_CanisterFuel_F"], [], true, true]);
{
    if (isNull _x) then {continue};
    private _sink = _x getVariable ["ace_refuel_sink", objNull];
    if (isNull _sink || {!(_x getVariable ["ace_refuel_isRefueling", false])}) then {continue};
    private _ratio = _x getVariable ["ace_refuel_tempFuel", fuel _sink];
    _x setVariable [QGVAR(refuelRatio), _ratio];
    private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
    if (!isNil "_cargo") then {_x setVariable [QGVAR(refuelCargo), _cargo]};
    private _entry = GVAR(refuels) getOrDefault [hashValue _x, []];
    if (_entry isNotEqualTo []) then {
        _entry set [7, _ratio];
        if (!isNil "_cargo") then {_entry set [8, _cargo]};
    };
} forEach _nozzles;
