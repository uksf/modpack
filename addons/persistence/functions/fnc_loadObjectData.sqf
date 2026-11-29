#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Loads saved object data

    Parameter(s):
        0: Object data <ARRAY>
        1: Force load <BOOLEAN>

    Return Value:
        None

    Example:
        [_data, _forceLoad] call uksf_persistence_fnc_loadObjectData
*/
params ["_data", ["_forceLoad", false]];

_data params ["_id", "_type", "_position", "_vectorDirAndUp", "_damage", "_fuel", "_turretWeapons", "_turretMagazines", "_pylonLoadout", "_logisticsCargo", "_attached", "_rackChannels", "_aceCargo", "_inventory", ["_aceFortifyData", [false, west]], ["_aceMedical", [0, false, false]], ["_aceRepair", [0, 0]], ["_customName", ""], ["_failedLastLoad", false]];
_aceFortifyData params ["_isAceFortification", "_aceFortifySide"];
_aceMedical params ["_medicalClass", "_medicalVehicle", "_medicalFacility"];
_aceRepair params ["_repairVehicle", "_repairFacility"];

if (isNil "_id" || isNil "_type") exitWith {
    WARNING("An object with no id or type tried to load. Aborting.");
};

TRACE_6("Loading object...",_id,_type,_position,_vectorDirAndUp,_damage,_fuel);

if !(_type isEqualType "") exitWith {
    WARNING_1("Tried to load empty data for id %1",_id);
};

private _object = objNull;
if ([GVAR(persistentObjectsHash), _id] call CBA_fnc_hashHasKey) then {
    TRACE_1("Loading object exists in mission, using",_id);
    _object = ([GVAR(persistentObjectsHash), _id] call CBA_fnc_hashGet);
    GVAR(missionObjects) deleteAt (GVAR(missionObjects) find _object);
};

if (isNull _object && {(nearestObjects [ASLToAGL _position, [_type], 0.5]) findIf {typeOf _x == _type && {_x in GVAR(missionObjects)}} > -1}) exitWith {
    WARNING_2("Skipped loading object %1. The mission already places a %2 at its saved position. Removing this object from persistence data",_id,_type);
    GVAR(pendingAbortedRemovals) pushBackUnique _id;
};

if (isNull _object) then {
    _object = _type createVehicle [0,0,0];
    _object setVariable ["ace_repair_editorLoadedWheels", 0];
    _object setVariable ["ace_repair_editorLoadedTracks", 0];
    _object setVectorDirAndUp _vectorDirAndUp;
};

if (!_forceLoad && {!([ASLToAGL _position, _object, (_vectorDirAndUp#0) call CBA_fnc_vectDir, GVAR(missionObjects)] call EFUNC(common,isPositionSafe))}) then {
    deleteVehicle _object;

    if (_failedLastLoad) exitWith {
        WARNING_2("Aborted loading object %1. Saved position %2 will clip with a mission placed object. This is the second failed load. Removing this object from persistence data",_id,_position);
        GVAR(abortedObjectIds) deleteAt (GVAR(abortedObjectIds) find _id);
        GVAR(pendingAbortedRemovals) pushBackUnique _id;
    };

    WARNING_2("Aborted loading object %1. Saved position %2 will clip with a mission placed object. Deleting object but marking it to not be removed from persistence data for this load. Object will be removed on the next failed load",_id,_position);
    GVAR(abortedObjectIds) pushBackUnique _id;
} else {
    _object setVariable [QGVAR(persistenceID), _id];
    [GVAR(persistentObjectsHash), _id, _object] call CBA_fnc_hashSet;
    GVAR(abortedObjectIds) deleteAt (GVAR(abortedObjectIds) find _id);

    _object setPosASL _position;
    _object setVectorDirAndUp _vectorDirAndUp;
    _object setDamage _damage;
    _object setFuel _fuel;

    private _currentTurretMagazines = magazinesAllTurrets _object;
    private _turretPaths = _currentTurretMagazines apply {_x#1};
    _turretPaths = _turretPaths arrayIntersect _turretPaths;
    private _pylonPaths = (configProperties [configOf _object >> "Components" >> "TransportPylonsComponent" >> "Pylons", "isClass _x"]) apply {getArray (_x >> "turret")};
    private _currentTurretWeapons = _turretPaths apply {[_x, _object weaponsTurret _x]};
    {
        private _turretPath = _x#0;
        {_object removeWeaponTurret [_x, _turretPath]} forEach _x#1;
    } forEach _currentTurretWeapons;
    {
        private _pylonWeapon = getText (EGVAR(common,configMagazines) >> _x >> "pylonWeapon");
        if (_pylonWeapon != "") then {_object removeWeaponGlobal _pylonWeapon};
    } forEach (getPylonMagazines _object);
    {_object removeMagazinesTurret [_x#0, _x#1]} forEach _currentTurretMagazines;
    {
        private _turretPath = _x#0;
        {_object addWeaponTurret [_x, _turretPath]} forEach _x#1;
    } forEach _turretWeapons;
    {_object addMagazineTurret [_x#0, _x#1, _x#2]} forEach _turretMagazines;
    {
        if (_forEachIndex < count _pylonPaths) then {
            _object setPylonLoadout [_forEachIndex + 1, _x#0, true, _pylonPaths select _forEachIndex];
            _object setAmmoOnPylon [_forEachIndex + 1, _x#1];
        };
    } forEach _pylonLoadout;
    [_object] call EFUNC(air_weapons,correctPilotPylon);

    if (finite (_logisticsCargo#0)) then {_object setAmmoCargo _logisticsCargo#0;};
    if (finite (_logisticsCargo#1)) then {_object setFuelCargo _logisticsCargo#1;};
    if (finite (_logisticsCargo#2)) then {_object setRepairCargo _logisticsCargo#2;};

    if (count _attached > 0) then {
        private _attachList = _object getVariable ["ace_attach_attached", []];
        {
            _x params ["_type", "_offset"];
            private _attachedObject = _type createVehicle [0,0,0];
            _attachedObject attachTo [_object, _offset];
            _attachList pushBack [_attachedObject, _type];
        } forEach _attached;
        _object setVariable ["ace_attach_attached", _attachList, true];
    };
    _object setVariable [QEGVAR(radios,rackChannels), _rackChannels, true];
    [QGVAR(setObjectCargo), [_object, _aceCargo, _inventory, _customName]] call CBA_fnc_localEvent;

    if (_isAceFortification) then {
        ["acex_fortify_objectPlaced", [objNull, _aceFortifySide, _object]] call CBA_fnc_globalEvent;
    };

    _object setVariable ["ace_medical_medicClass", _medicalClass, true];
    _object setVariable ["ace_medical_isMedicalVehicle", _medicalVehicle, true];
    _object setVariable ["ace_medical_isMedicalFacility", _medicalFacility, true];
    _object setVariable ["ace_isRepairVehicle", _repairVehicle, true];
    _object setVariable ["ace_isRepairFacility", _repairFacility, true];

    if (_object isKindOf "UAV") then {
        createVehicleCrew _object;
    };

    if (_object isKindOf QGVAR(markerAmmo)) then {
        [QGVAR(addLogisticsMarker), _object] call CBA_fnc_localEvent;
    };
};
