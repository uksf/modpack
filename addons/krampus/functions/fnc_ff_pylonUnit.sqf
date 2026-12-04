#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Applies the class pylon loadout to a local vehicle with default pylons

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_pylonUnit
*/
params ["_v"];
if (!local _v || {!alive _v} || {_v getVariable ["FF_pylonsDone", false]}) exitWith {};
private _want = getArray (configOf _v >> "FF_pylons");
if (count _want == 0) exitWith {};
_v setVariable ["FF_pylonsDone", true];
private _def = (configProperties [configOf _v >> "Components" >> "TransportPylonsComponent" >> "pylons", "isClass _x"]) apply {toLower getText (_x >> "attachment")};
if !(((getPylonMagazines _v) apply {toLower _x}) isEqualTo _def) exitWith {};
[_v, _want] call uksf_krampus_fnc_ff_pylonApply;
