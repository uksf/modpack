#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Set a fuel baseline for every nozzle that is refuelling now, so the next tick counts only fuel moved after handlers are attached. A container baseline is the current cargo stored on the sink. A tank baseline is that nozzle's ace_refuel_tempFuel, else the sink's fuel, stored as [sink, level] on the nozzle. An idle nozzle is left without a baseline; a later start takes its baseline from the refuel start or refuel event where that event runs, and otherwise the first tick uses the tick amount. A nozzle seen by a start or refuel event is included, as is any connected fuel nozzle or canister still marked refuelling.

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
    private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
    if (!isNil "_cargo") then {
        _sink setVariable [QGVAR(refuelCounted), _cargo];
        GVAR(refuelSinks) pushBackUnique _sink;
    };
    private _level = _x getVariable ["ace_refuel_tempFuel", fuel _sink];
    _x setVariable [QGVAR(refuelLevel), [_sink, _level]];
    private _entry = GVAR(refuels) getOrDefault [str (hashValue _x) + "|" + str (hashValue _sink), []];
    if (_entry isNotEqualTo [] && {isNil "_cargo"}) then {_entry set [7, _level]};
} forEach _nozzles;
