#include "script_component.hpp"
/*
    Author:
        Bridg

    Description:
        Registers a ground commander module entity in the matching array

    Parameters:
        0: Event mode <STRING>
        1: Event arguments [_module] <ARRAY>

    Return value:
        Nothing

    Example:
        ["init", [_module]] call uksf_aigroundcommander_fnc_registerModule
*/
(_this select 1) params ["_module"];

switch (toLower typeOf _module) do {
    case (toLower QGVAR(apcSpawnModule)): { GVAR(apcSpawns) pushBack _module; };
    case (toLower QGVAR(carSpawnModule)): { GVAR(carSpawns) pushBack _module; };
    case (toLower QGVAR(infantrySpawnModule)): { GVAR(infantrySpawns) pushBack _module; };
    case (toLower QGVAR(stagingAreaModule)): { GVAR(stagingAreas) pushBack _module; };
    case (toLower QGVAR(tankSpawnModule)): { GVAR(tankSpawns) pushBack _module; };
};
