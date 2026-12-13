#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a class definition once per class string for this producer. A charge class that is not a vehicle is read from CfgAmmo.
    Parameter(s):
        0: Class name <STRING>
        1: Config root <STRING>
    Return Value:
        None
    Example:
        ["B_Soldier_F", "CfgVehicles"] call uksf_telemetry_fnc_captureClass
*/
params ["_class", ["_root", "CfgVehicles"]];
if (_class isEqualTo "") exitWith {};
if (isNil QGVAR(captureClasses)) then {GVAR(captureClasses) = createHashMap};
if (_class in GVAR(captureClasses)) exitWith {};
private _cfg = configFile >> _root >> _class;
if (!isClass _cfg && {_root isEqualTo "CfgVehicles"} && {isClass (configFile >> "CfgAmmo" >> _class)}) then {
    _root = "CfgAmmo";
    _cfg = configFile >> _root >> _class;
};
if (!isClass _cfg) exitWith {};
GVAR(captureClasses) set [_class, true];
private _category = getText (_cfg >> "editorSubcategory");
if (_category isEqualTo "") then {_category = getText (_cfg >> "vehicleClass")};
[25, [_class, _root, getText (_cfg >> "displayName"), _category, ""]] call FUNC(eventEmit);
