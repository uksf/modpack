fid_fnc_result = {
    params ["_name", "_actual", "_expected"];
    diag_log text format ["[FID] %1|%2|%3 expected %4", _name, _actual isEqualTo _expected, _actual, _expected];
};

fid_fnc_spawn = {
    params ["_type", "_index"];
    private _object = createVehicle [_type, [3000 + 25 * _index, 3000, 0], [], 0, "NONE"];
    [_object, format ["fid_%1", _index]] call uksf_persistence_fnc_markObjectAsPersistent;
    _object
};

fid_fnc_object = {
    params ["_index"];
    [uksf_persistence_persistentObjectsHash, format ["fid_%1", _index]] call CBA_fnc_hashGet
};

fid_fnc_records = {
    (uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []]) apply {_x#0}
};

fid_fnc_roles = {
    params ["_object"];
    [[_object] call ace_medical_treatment_fnc_isMedicalVehicle, [_object] call ace_repair_fnc_isRepairVehicle]
};

fid_fnc_inventory = {
    params ["_object"];
    [
        weaponsItemsCargo _object,
        magazinesAmmoCargo _object,
        (everyContainer _object) apply {
            _x params ["_class", "_nested"];
            [_class, itemCargo _nested, magazinesAmmoCargo _nested, weaponsItemsCargo _nested]
        }
    ]
};

fid_fnc_reload = {
    params ["_index"];
    private _object = [_index] call fid_fnc_object;
    private _data = [_object] call uksf_persistence_fnc_getObjectData;
    deleteVehicleCrew _object;
    {detach _x; deleteVehicle _x} forEach attachedObjects _object;
    deleteVehicle _object;
    [uksf_persistence_persistentObjectsHash, format ["fid_%1", _index], objNull] call CBA_fnc_hashSet;
    [_data, true] call uksf_persistence_fnc_loadObjectData;
    _data
};

fid_fnc_start = {
    private _ambulance = ["B_Truck_01_medical_F", 0] call fid_fnc_spawn;
    private _repair = ["B_Truck_01_Repair_F", 1] call fid_fnc_spawn;
    private _damaged = ["B_MRAP_01_F", 2] call fid_fnc_spawn;
    _damaged setDamage 0.2;
    _damaged setHitPointDamage ["HitEngine", 0.8];
    _damaged setHitPointDamage ["HitLFWheel", 1];
    fid_damage = (getAllHitPointsDamage _damaged)#2;

    {createVehicleCrew ([_x, 3 + _forEachIndex] call fid_fnc_spawn)} forEach ["B_UAV_01_F", "B_UGV_01_F", "B_Static_Designator_01_F"];

    private _strobed = ["B_MRAP_01_F", 6] call fid_fnc_spawn;
    private _strobe = "ACE_IR_Strobe_Effect" createVehicle [0, 0, 0];
    _strobe attachTo [_strobed, [0, 1, 1]];
    _strobed setVariable ["ace_attach_attached", [[_strobe, "ACE_IR_Strobe_Item"], [objNull, "ACE_IR_Strobe_Item"]], true];

    private _crate = ["Box_NATO_Equip_F", 7] call fid_fnc_spawn;
    clearWeaponCargoGlobal _crate;
    clearMagazineCargoGlobal _crate;
    clearItemCargoGlobal _crate;
    clearBackpackCargoGlobal _crate;
    _crate addWeaponWithAttachmentsCargoGlobal [["arifle_MX_F", "muzzle_snds_H", "acc_flashlight", "optic_Aco", ["30Rnd_65x39_caseless_mag", 12], [], "bipod_01_F_snd"], 2];
    _crate addMagazineAmmoCargo ["30Rnd_65x39_caseless_mag", 2, 7];
    _crate addMagazineAmmoCargo ["30Rnd_65x39_caseless_mag", 1, 30];
    _crate addItemCargoGlobal ["ACE_fieldDressing", 4];
    _crate addItemCargoGlobal ["V_PlateCarrier1_rgr", 1];
    _crate addBackpackCargoGlobal ["B_AssaultPack_mcamo", 2];
    private _containers = everyContainer _crate;
    {(_x#1) addItemCargoGlobal ["ACE_morphine", _forEachIndex + 1]} forEach _containers;
    (_containers#0#1) addMagazineAmmoCargo ["16Rnd_9x21_Mag", 1, 5];
    fid_inventory = [_crate] call fid_fnc_inventory;
    fid_items = getItemCargo _crate;

    private _legacy = ["Box_NATO_Equip_F", 8] call fid_fnc_spawn;
    private _legacyData = [_legacy] call uksf_persistence_fnc_getObjectData;
    deleteVehicle _legacy;
    [uksf_persistence_persistentObjectsHash, "fid_8", objNull] call CBA_fnc_hashSet;
    _legacyData resize 18;
    _legacyData set [13, [[["arifle_MX_F"], [3]], [["30Rnd_65x39_caseless_mag"], [5]], [["ACE_fieldDressing"], [2]], [["B_AssaultPack_mcamo"], [1]]]];
    [_legacyData, true] call uksf_persistence_fnc_loadObjectData;

    private _bowser = ["B_Truck_01_fuel_F", 9] call fid_fnc_spawn;
    [_bowser, 1000] call ace_refuel_fnc_setFuel;

    fid_reloaded = [0, 1, 2, 3, 4, 5, 6, 7, 9] apply {[_x] call fid_fnc_reload};
    [{call fid_fnc_checkReload}, [], 5] call CBA_fnc_waitAndExecute;
    true
};

fid_fnc_checkReload = {
    ["ambulance keeps its role", [[0] call fid_fnc_object] call fid_fnc_roles, [true, false]] call fid_fnc_result;
    ["repair truck keeps its role", [[1] call fid_fnc_object] call fid_fnc_roles, [false, true]] call fid_fnc_result;
    private _hits = (getAllHitPointsDamage ([2] call fid_fnc_object))#2;
    private _wrong = [];
    {if (abs (_x - (_hits param [_forEachIndex, -1])) > 0.01) then {_wrong pushBack [_forEachIndex, _x, _hits param [_forEachIndex, -1]]}} forEach fid_damage;
    ["hit point damage is restored", _wrong, []] call fid_fnc_result;
    {
        [format ["%1 has its crew", typeOf ([_x] call fid_fnc_object)], crew ([_x] call fid_fnc_object) isNotEqualTo [], true] call fid_fnc_result;
    } forEach [3, 4, 5];
    private _attached = ([6] call fid_fnc_object) getVariable ["ace_attach_attached", []];
    ["attached strobe is restored once", _attached apply {[typeOf (_x#0), _x#1]}, [["ACE_IR_Strobe_Effect", "ACE_IR_Strobe_Item"]]] call fid_fnc_result;

    private _crate = [7] call fid_fnc_object;
    private _inventory = [_crate] call fid_fnc_inventory;
    {
        private _actual = +(_inventory select _forEachIndex);
        private _expected = +(fid_inventory select _forEachIndex);
        _actual = _actual apply {str _x};
        _expected = _expected apply {str _x};
        _actual sort true;
        _expected sort true;
        [format ["crate %1 are restored", _x], _actual, _expected] call fid_fnc_result;
    } forEach ["weapons", "magazines", "containers"];
    private _items = getItemCargo _crate;
    ["crate items are restored", (fid_items#0) apply {[_x, (_items#1) param [(_items#0) find _x, 0]]}, (fid_items#0) apply {[_x, (fid_items#1)#((fid_items#0) find _x)]}] call fid_fnc_result;

    private _legacy = [8] call fid_fnc_object;
    ["inventory from an older save is restored", [getWeaponCargo _legacy, getMagazineCargo _legacy, getItemCargo _legacy, getBackpackCargo _legacy], [[["arifle_MX_F"], [3]], [["30Rnd_65x39_caseless_mag"], [5]], [["ACE_fieldDressing"], [2]], [["B_AssaultPack_mcamo"], [1]]]] call fid_fnc_result;
    ["fuel truck keeps the fuel it has left", [[9] call fid_fnc_object] call ace_refuel_fnc_getFuel, 1000] call fid_fnc_result;
    call fid_fnc_save;
};

fid_fnc_save = {
    private _truck = ["B_Truck_01_covered_F", 10] call fid_fnc_spawn;
    private _box = ["ACE_medicalSupplyCrate", 11] call fid_fnc_spawn;
    _box setPosASL (_truck modelToWorldWorld [0, -7, 0]);
    private _fence = ["Land_BagFence_Round_F", 12] call fid_fnc_spawn;
    private _loose = ["Box_NATO_Ammo_F", 13] call fid_fnc_spawn;
    uksf_persistence_deletedPersistentObjects = ["_0f8fad5b-d9cb-469f-a165-70867728950e", "_custom", "fid_gone", "fid_13"];
    private _unknown = [_loose] call uksf_persistence_fnc_getObjectData;
    _unknown set [0, "fid_14"];
    _unknown set [1, "fid_class_from_a_missing_mod"];
    _unknown set [2, [3400, 3400, 0]];
    uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", ([_truck, _box, _fence, _loose] apply {[_x] call uksf_persistence_fnc_getObjectData}) + [_unknown]];
    [_unknown] call uksf_persistence_fnc_loadObjectData;

    ["crate loads into the truck", [_box, _truck] call ace_cargo_fnc_loadItem, true] call fid_fnc_result;
    ["acex_fortify_objectDeleted", [objNull, west, _fence]] call CBA_fnc_globalEvent;
    deleteVehicle _fence;

    fid_serializers = uksf_persistence_serializers;
    uksf_persistence_serializers = [["fid_custom", {"written"}]];
    fid_called = false;
    [{call fid_fnc_runSave}, [], 1] call CBA_fnc_waitAndExecute;
};

fid_fnc_runSave = {
    [{fid_called = true}, {}] call uksf_persistence_fnc_shutdownSave;
    [{fid_called}, {call fid_fnc_checkSave}, [], 20, {call fid_fnc_checkSave}] call CBA_fnc_waitUntilAndExecute;
};

fid_fnc_checkSave = {
    ["save finishes", fid_called, true] call fid_fnc_result;
    ["serializer data is staged", uksf_persistence_dataNamespace getVariable ["fid_custom", ""], "written"] call fid_fnc_result;
    private _records = call fid_fnc_records;
    ["crate in a truck has no record of its own", "fid_11" in _records, false] call fid_fnc_result;
    private _truckRecord = (uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []]) select {_x#0 == "fid_10"};
    ["the truck record holds the crate", "ACE_medicalSupplyCrate" in ((_truckRecord#0#12) apply {_x#0}), true] call fid_fnc_result;
    ["picked-up fortification has no record", "fid_12" in _records, false] call fid_fnc_result;
    ["untouched crate keeps its record", "fid_13" in _records, true] call fid_fnc_result;
    private _deleted = uksf_persistence_dataNamespace getVariable ["uksf_persistence_deletedObjects", []];
    ["removed objects are recorded as deleted", ["fid_gone", "fid_11", "fid_12"] - _deleted, []] call fid_fnc_result;
    ["object from a missing mod keeps its record", "fid_14" in _records, true] call fid_fnc_result;
    ["object from a missing mod is not recorded as deleted", "fid_14" in _deleted, false] call fid_fnc_result;
    ["no junk IDs in the deleted list", _deleted select {_x select [0, 1] == "_"}, ["_custom"]] call fid_fnc_result;

    ["a saved object is not in the deleted list", "fid_13" in _deleted, false] call fid_fnc_result;

    private _truck = [10] call fid_fnc_object;
    {detach _x; deleteVehicle _x} forEach attachedObjects _truck;
    deleteVehicle _truck;
    [uksf_persistence_persistentObjectsHash, "fid_10", objNull] call CBA_fnc_hashSet;
    [uksf_persistence_persistentObjectsHash, "fid_11", objNull] call CBA_fnc_hashSet;
    [_truckRecord#0, true] call uksf_persistence_fnc_loadObjectData;
    [{call fid_fnc_unload}, [], 3] call CBA_fnc_waitAndExecute;
};

fid_fnc_unload = {
    private _truck = [10] call fid_fnc_object;
    private _box = [11] call fid_fnc_object;
    ["crate in a loaded truck keeps its ID", _box in (_truck getVariable ["ace_cargo_loaded", []]), true] call fid_fnc_result;
    [_box, _truck] call ace_cargo_fnc_unloadItem;
    fid_called = false;
    [{
        [{fid_called = true}] call uksf_persistence_fnc_shutdownSave;
        [{fid_called}, {call fid_fnc_checkUnloaded}, [], 20, {call fid_fnc_checkUnloaded}] call CBA_fnc_waitUntilAndExecute;
    }, [], 2] call CBA_fnc_waitAndExecute;
};

fid_fnc_checkUnloaded = {
    ["unloaded crate has a record of its own again", "fid_11" in (call fid_fnc_records), true] call fid_fnc_result;
    ["unloaded crate is no longer recorded as deleted", "fid_11" in (uksf_persistence_dataNamespace getVariable ["uksf_persistence_deletedObjects", []]), false] call fid_fnc_result;
    uksf_persistence_serializers = fid_serializers;
    diag_log text "[FID] finished";
};

[{call fid_fnc_start}, [], 1] call CBA_fnc_waitAndExecute;
true
