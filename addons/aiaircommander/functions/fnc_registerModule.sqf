#include "script_component.hpp"
/*
    Author:
        Bridg

    Description:
        Registers an air commander module entity in the matching array

    Parameters:
        0: Event mode <STRING>
        1: Event arguments [_module] <ARRAY>

    Return value:
        Nothing

    Example:
        ["init", [_module]] call uksf_aiaircommander_fnc_registerModule
*/
(_this select 1) params ["_module"];

switch (toLower typeOf _module) do {
    case (toLower QGVAR(aaSiteModule)): { GVAR(aaSites) pushBack _module; };
    case (toLower QGVAR(aaSpawnModule)): { GVAR(aaSpawns) pushBack _module; };
    case (toLower QGVAR(airspaceCentreModule)): { GVAR(airspaceCentre) pushBack _module; };
    case (toLower QGVAR(enemyAirfieldModule)): { GVAR(enemyAirfields) pushBack _module; };
    case (toLower QGVAR(heliSpawnModule)): { GVAR(heliSpawns) pushBack _module; };
    case (toLower QGVAR(planeSpawnModule)): { GVAR(planeSpawns) pushBack _module; };
};
