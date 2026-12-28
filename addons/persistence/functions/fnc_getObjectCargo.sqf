#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Gets an objects inventory and ACE cargo, recursively. The entry of a
        persistent object ends with its persistence ID, so it is still
        persistent when it is unloaded after a load.

    Parameter(s):
        0: Object <OBJECT>

    Return Value:
        Cargo <ARRAY>

    Example:
        [_object] call uksf_persistence_fnc_getObjectCargo
*/
params ["_object"];

private _loadedCargo = _object getVariable ["ace_cargo_loaded", []];
TRACE_2("Getting object cargo",_object,_loadedCargo);
private _aceCargo = [];
{
    private _type = _x;
    private _xAceCargo = [];
    private _inventory = [];
    private _customName = "";
    private _id = "";
    if (_x isEqualType objNull) then {
        _type = typeOf _x;
        _xAceCargo = [_x] call FUNC(getObjectCargo);
        _inventory = [_x] call FUNC(getInventory);
        _customName = _x getVariable ["ace_cargo_customName", ""];
        _id = _x getVariable [QGVAR(persistenceID), ""];
    };
    TRACE_4("Found cargo",_type,_xAceCargo,_inventory,_customName);
    private _entry = [_type, _xAceCargo, _inventory, _customName];
    if (_id != "") then {
        _entry pushBack _id;
    };
    _aceCargo pushBack _entry;
} forEach _loadedCargo;

TRACE_1("Got cargo",_aceCargo);
_aceCargo
