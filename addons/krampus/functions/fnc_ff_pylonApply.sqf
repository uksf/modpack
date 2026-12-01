#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Puts a pylon loadout on a vehicle

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_pylonApply
*/
params ["_v", "_pylons"];
{
    private _w = getText (configFile >> "CfgMagazines" >> _x >> "pylonWeapon");
    if (_w != "") then {
        _v removeWeaponGlobal _w;
        {_v removeWeaponTurret [_w, _x]} forEach allTurrets [_v, false];
    };
} forEach (getPylonMagazines _v);
{
    _x params [["_m", ""], ["_t", []]];
    _v setPylonLoadout [_forEachIndex + 1, _m, true, _t];
} forEach _pylons;
