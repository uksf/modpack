#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Applies faction setup to existing entities and to every entity created later

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_randomInit
*/
if (!isNil "FF_UKSF_KRAMPUS_randomInit") exitWith {};
FF_UKSF_KRAMPUS_randomInit = true;
{[_x] call uksf_krampus_fnc_ff_loadoutUnit; [_x] call uksf_krampus_fnc_ff_randomUnit; [_x] call uksf_krampus_fnc_ff_identityUnit} forEach allUnits;
{[_x] call uksf_krampus_fnc_ff_pylonUnit} forEach vehicles;
addMissionEventHandler ["EntityCreated", {
    params ["_e"];
    if (_e isKindOf "CAManBase" && {isArray (configOf _e >> "FF_loadout") || {isArray (configOf _e >> "FF_random")} || {isArray (configOf _e >> "FF_identity")} || {isText (configOf _e >> "FF_insignia")} || {isArray (configOf _e >> "FF_textures")}}) then {
        _e spawn {sleep 0.1; [_this] call uksf_krampus_fnc_ff_loadoutUnit; [_this] call uksf_krampus_fnc_ff_randomUnit; [_this] call uksf_krampus_fnc_ff_identityUnit};
    };
    if (isArray (configOf _e >> "FF_pylons")) then {
        _e spawn {sleep 0.1; [_this] call uksf_krampus_fnc_ff_pylonUnit};
    };
}];
