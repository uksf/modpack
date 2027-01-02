#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sets an objects inventory and ACE cargo, recursively

    Parameter(s):
        0: Object <OBJECT>
        1: Ace Cargo <ARRAY>
        2: Inventory <ARRAY>
        3: Custom name <STRING>

    Return Value:
        None

    Example:
        [_object, _aceCargo, _inventory, _customName] call uksf_persistence_fnc_setObjectCargo
*/
params ["_object", "_aceCargo", "_inventory", ["_customName", ""]];
TRACE_3("Setting object cargo",_object,_aceCargo,_inventory);

private _generation = missionNamespace getVariable [QEGVAR(lifecycle,generation), 0];

private _initCargo = _object getVariable ["ace_cargo_loaded", []];
{[_x, _object] call ace_cargo_fnc_removeCargoItem} forEach _initCargo;

GVAR(cargoPending) = GVAR(cargoPending) + 1;
[{
    params ["_object", "_inventory", "_generation"];
    if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {
        GVAR(cargoPending) = (GVAR(cargoPending) - 1) max 0;
    };
    if (count _inventory < 4) exitWith {
        WARNING_1("Malformed inventory data for %1, skipping inventory restore",_object);
        GVAR(cargoPending) = (GVAR(cargoPending) - 1) max 0;
        call FUNC(loadReady);
    };

    [_object, _inventory] call FUNC(setInventory);
    GVAR(cargoPending) = (GVAR(cargoPending) - 1) max 0;
    call FUNC(loadReady);
}, [_object, _inventory, _generation]] call CBA_fnc_execNextFrame;

{
    _x params ["_type", "_xAceCargo", "_inventory", ["_customName", ""], ["_id", ""]];

    private _cargoObject = _type;
    if (_xAceCargo isNotEqualTo [] || {(_inventory select {count _x > 0}) isNotEqualTo []}) then {
        _cargoObject = createVehicle [_type, [0,0,0], [], 0, "NONE"];
        if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isEqualTo _generation) then {
            [QGVAR(setObjectCargo), [_cargoObject, _xAceCargo, _inventory, _customName]] call CBA_fnc_localEvent;
        };
    };

    if (_cargoObject isEqualType "" && {_customName != "" || {_id != ""}}) then {
        _cargoObject = createVehicle [_type, [0,0,0], [], 0, "NONE"];
        if (_customName != "") then {
            _cargoObject setVariable ["ace_cargo_customName", _customName, true];
        };
    };

    if (_id != "") then {
        [_cargoObject, _id] call FUNC(markObjectAsPersistent);
    };

    [_cargoObject, _object, true] call ace_cargo_fnc_loadItem;
} forEach _aceCargo;

if (_customName != "") then {
    _object setVariable ["ace_cargo_customName", _customName, true];
};
