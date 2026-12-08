#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Applies the designed loadout when the engine-filled loadout differs from it

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_loadoutUnit
*/
params ["_u", ["_atInit", false]];
if (!local _u || {!alive _u} || {!isNil {_u getVariable "FF_loadoutDone"}}) exitWith {};
private _want = getArray (configOf _u >> "FF_loadout");
if (count _want < 10) exitWith {};
_u setVariable ["FF_loadoutDone", true];
private _def = getUnitLoadout (typeOf _u);
private _cur = getUnitLoadout _u;
private _cont = {params ["_l"]; [3, 4, 5] apply {toLower ((_l # _x) param [0, ""])}};
private _cc = [_cur] call _cont; private _dc = [_def] call _cont;
private _lost = _cc isNotEqualTo _dc && {({(_cc # _x) != (_dc # _x) && {(_cc # _x) != ""}} count [0, 1, 2]) == 0};
if (!_atInit && {_cur isNotEqualTo _def} && {!_lost}) exitWith {};
private _norm = {
    params ["_l"];
    private _w = [0, 1, 2, 8] apply {
        private _x0 = _l # _x;
        if (_x0 isEqualType [] && {count _x0 > 0}) then {
            private _b = [_x0 # 0] call BIS_fnc_baseWeapon;
            [toLower ([_b, _x0 # 0] select (_b == "")), toLower (_x0 param [1, ""]), toLower (_x0 param [2, ""]), toLower (_x0 param [3, ""]), toLower str (_x0 param [4, []]), toLower (_x0 param [6, ""])]
        } else {[]}
    };
    private _items = [];
    {
        {
            private _e = _x # 0;
            private _n = _x param [1, 1];
            if !(_n isEqualType 0) then {_n = 1};
            _e = if (_e isEqualType []) then {str (_e apply {if (_x isEqualType "") then {toLower _x} else {_x}})} else {toLower _e};
            for "_i" from 1 to _n do {_items pushBack _e};
        } forEach ((_l # _x) param [1, []]);
    } forEach [3, 4, 5];
    _items sort true;
    str [_w, [3, 4, 5] apply {toLower ((_l # _x) param [0, ""])}, _items, toLower (_l # 6), toLower (_l # 7), (_l # 9) apply {toLower _x}]
};
if (([_def] call _norm) != ([_want] call _norm) || {_lost}) then {_u setUnitLoadout _want; _u setVariable ["FF_defLoadout", _want]} else {_u setVariable ["FF_defLoadout", _def]};
private _lk = getArray (configOf _u >> "FF_lock");
[_u, _want, _lk param [0, []], _lk param [1, 30], configName inheritsFrom configOf _u, (getArray (configOf _u >> "FF_random")) apply {_x # 0}] call uksf_krampus_fnc_ff_gearLock;
