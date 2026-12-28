#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Applies prefab object data to given object

    Parameters:
        0: Object <OBJECT>
        1: Object data <ARRAY>

    Return value:
        Nothing

    Example:
        [_object, _objectData] call uksf_safehouses_fnc_applyObjectData
*/
params ["_object", "_objectData"];

if !(isServer) exitWith {};

_objectData params ["", "_objectState"];
_objectState params ["_hidden", "_damageAllowed", "_simulationEnabled", "_damage", "_fuel", "_inventory", "_aceMedical", "_aceRepair"];
_aceMedical params ["_medicalVehicle", "_medicalFacility"];
_aceRepair params ["_repairVehicle", "_repairFacility"];

_object hideObjectGlobal _hidden;
_object allowDamage _damageAllowed;
_object enableSimulationGlobal _simulationEnabled;
_object setDamage _damage;
_object setFuel _fuel;

[_object, _inventory] spawn {
    _this call EFUNC(persistence,setInventory);
};

{
    _x params ["_role", "_value"];
    if !(_value in [0, false]) then {
        _object setVariable [_role, _value, true];
    };
} forEach [
    ["ace_medical_isMedicalVehicle", _medicalVehicle],
    ["ace_medical_isMedicalFacility", _medicalFacility],
    ["ace_isRepairVehicle", _repairVehicle],
    ["ace_isRepairFacility", _repairFacility]
];

_object setVariable [QEGVAR(persistence,excluded), true];
