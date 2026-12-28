#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Gets everything stored in a container. The first four entries are class
        and count pairs. The fifth entry holds the full contents: weapons with
        their attachments and loaded magazines, magazines with their ammo
        count, items, and nested containers with their own contents. A count is
        always the first value of a contents entry, so the API parser never
        reads a list of entries as a hashmap. Radios are saved by base class.

    Parameter(s):
        0: Container <OBJECT>

    Return Value:
        Inventory [weapons, magazines, items, backpacks, contents] <ARRAY>
            contents: [
                [[count, weaponsItemsCargo entry], ...],
                [[count, magazine class, ammo], ...],
                [[count, item class], ...],
                [[count, container class, contents], ...]
            ]

    Example:
        [_crate] call uksf_persistence_fnc_getInventory
*/
params ["_container"];

private _fnc_countEntries = {
    params ["_entries"];

    private _unique = _entries arrayIntersect _entries;
    _unique apply {
        private _entry = _x;
        [{_x isEqualTo _entry} count _entries] + _entry
    }
};

private _fnc_getContents = {
    params ["_container"];

    private _items = itemCargo _container;
    private _containers = (everyContainer _container) apply {
        _x params ["_class", "_nested"];
        _items deleteAt (_items find _class);
        [_class, [_nested] call _fnc_getContents]
    };

    [
        [(weaponsItemsCargo _container) apply {[_x]}] call _fnc_countEntries,
        [magazinesAmmoCargo _container] call _fnc_countEntries,
        [_items apply {[_x]}] call _fnc_countEntries,
        [_containers] call _fnc_countEntries
    ]
};

[
    getWeaponCargo _container,
    getMagazineCargo _container,
    getItemCargo _container,
    getBackpackCargo _container,
    [[_container] call _fnc_getContents] call EFUNC(radios,sanitiseLoadout)
]
