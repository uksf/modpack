#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Applies loadout, random gear, identity and pylons to Eden entities

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_randomEden
*/
private _disp = findDisplay 313;
if (isNull _disp) exitWith {};
if !(_disp getVariable ["FF_UKSF_KRAMPUS_randomEH", false]) then {
    _disp setVariable ["FF_UKSF_KRAMPUS_randomEH", true];
    add3DENEventHandler ["OnHistoryChange", {[] spawn {uiSleep 0.1; call uksf_krampus_fnc_ff_randomEden}}];
};
{
    if (_x isKindOf "CAManBase" && {isNil {_x getVariable "FF_loadoutDone"}}) then {[_x] call uksf_krampus_fnc_ff_loadoutUnit};
    if (_x isKindOf "CAManBase" && {isNil {_x getVariable "FF_randomDone"}} && {isArray (configOf _x >> "FF_random")}) then {[_x] call uksf_krampus_fnc_ff_randomUnit};
    if (_x isKindOf "CAManBase" && {isNil {_x getVariable "FF_identityDone"}}) then {[_x] call uksf_krampus_fnc_ff_identityUnit};
    if (isNil {_x getVariable "FF_pylonsDone"} && {isArray (configOf _x >> "FF_pylons")}) then {[_x] call uksf_krampus_fnc_ff_pylonUnit};
} forEach (all3DENEntities # 0);
