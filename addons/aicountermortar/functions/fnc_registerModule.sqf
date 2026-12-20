#include "script_component.hpp"
/*
    Author:
        Adam Bridgford

    Description:
        Registers a counter-mortar spawn module entity in the matching array

    Parameters:
        0: Event mode <STRING>
        1: Event arguments [_module] <ARRAY>

    Return value:
        Nothing

    Example:
        ["init", [_module]] call uksf_aicountermortar_fnc_registerModule
*/
(_this select 1) params ["_module"];

if (!isServer) exitWith {};

switch (toLower typeOf _module) do {
    case (toLower QGVAR(airSpawnModule)): { GVAR(airSpawns) pushBack _module; };
    case (toLower QGVAR(groundSpawnModule)): { GVAR(groundSpawns) pushBack _module; };
};
