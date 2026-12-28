#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Replaces everything stored in a container with a saved inventory. An
        inventory saved before the full contents were recorded has only class
        and count pairs, and is restored from those.

    Parameter(s):
        0: Container <OBJECT>
        1: Inventory from uksf_persistence_fnc_getInventory <ARRAY>

    Return Value:
        None

    Example:
        [_crate, _inventory] call uksf_persistence_fnc_setInventory
*/
params ["_container", "_inventory"];
_inventory params ["_weapons", "_magazines", "_items", "_backpacks", ["_contents", []]];

private _fnc_clear = {
    params ["_container"];

    clearWeaponCargoGlobal _container;
    clearMagazineCargoGlobal _container;
    clearItemCargoGlobal _container;
    clearBackpackCargoGlobal _container;
};

private _fnc_addContents = {
    params ["_container", "_contents"];
    _contents params ["_weapons", "_magazines", "_items", "_containers"];

    {_container addWeaponWithAttachmentsCargoGlobal [_x#1, _x#0]} forEach _weapons;
    {_container addMagazineAmmoCargo [_x#1, _x#0, _x#2]} forEach _magazines;
    {_container addItemCargoGlobal [_x#1, _x#0]} forEach _items;
    {
        _x params ["_count", "_class", "_nestedContents"];

        for "_i" from 1 to _count do {
            private _existing = (everyContainer _container) apply {_x#1};
            if (getNumber (configFile >> "CfgVehicles" >> _class >> "isBackpack") == 1) then {
                _container addBackpackCargoGlobal [_class, 1];
            } else {
                _container addItemCargoGlobal [_class, 1];
            };
            private _added = ((everyContainer _container) apply {_x#1}) - _existing;
            if (_added isEqualTo []) then {
                WARNING_2("Could not find %1 after adding it to %2, its contents are not restored",_class,_container);
            } else {
                [_added#0] call _fnc_clear;
                [_added#0, _nestedContents] call _fnc_addContents;
            };
        };
    } forEach _containers;
};

[_container] call _fnc_clear;

if (_contents isNotEqualTo []) exitWith {
    [_container, _contents] call _fnc_addContents;
};

{_container addWeaponCargoGlobal [_x, (_weapons#1)#_forEachIndex]} forEach (_weapons#0);
{_container addMagazineCargoGlobal [_x, (_magazines#1)#_forEachIndex]} forEach (_magazines#0);
{_container addItemCargoGlobal [_x, (_items#1)#_forEachIndex]} forEach (_items#0);
{_container addBackpackCargoGlobal [_x, (_backpacks#1)#_forEachIndex]} forEach (_backpacks#0);
