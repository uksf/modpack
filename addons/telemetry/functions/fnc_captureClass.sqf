#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a class definition once per config root and class string for this producer. A charge class that is not a vehicle is read from CfgAmmo. The last field holds one static class fact for its root: the round count of a magazine, the ACE refuel capacity of a land vehicle, aircraft or ship (0 when it has none), structure for a building, empty for any other CfgVehicles class, the weapon type of a weapon, or the simulation of an ammo class.
    Parameter(s):
        0: Class name <STRING>
        1: Config root <STRING>
        2: Capture frame stamp, or [] to read the clock <ARRAY>
    Return Value:
        None
    Example:
        ["B_Soldier_F", "CfgVehicles"] call uksf_telemetry_fnc_captureClass
*/
params ["_class", ["_root", "CfgVehicles"], ["_stamp", []]];
if (_class isEqualTo "") exitWith {};
private _key = _root + "|" + _class;
if (_key in GVAR(captureClasses)) exitWith {};
private _cfg = configFile >> _root >> _class;
if (!isClass _cfg && {_root isEqualTo "CfgVehicles"} && {isClass (configFile >> "CfgAmmo" >> _class)}) then {
    _root = "CfgAmmo";
    _cfg = configFile >> _root >> _class;
    _key = _root + "|" + _class;
};
if (!isClass _cfg || {_key in GVAR(captureClasses)}) exitWith {};
GVAR(captureClasses) set [_key, true];
private _category = getText (_cfg >> "editorSubcategory");
if (_category isEqualTo "") then {_category = getText (_cfg >> "vehicleClass")};
private _fact = switch (_root) do {
    case "CfgMagazines": {getNumber (_cfg >> "count")};
    case "CfgWeapons": {(_class call BIS_fnc_itemType) select 1};
    case "CfgAmmo": {getText (_cfg >> "simulation")};
    default {
        if (_class isKindOf "Building") then {"structure"} else {
            ["", getNumber (_cfg >> "ace_refuel_fuelCapacity")] select (_class isKindOf "LandVehicle" || {_class isKindOf "Air"} || {_class isKindOf "Ship"})
        }
    };
};
[25, [_class, _root, getText (_cfg >> "displayName"), _category, _fact], _stamp] call FUNC(eventEmit);
