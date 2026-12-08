#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Returns a loadout with a random pick for each slot that has a pool

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_randomApply
*/
params ["_lo", "_pools", ["_forced", createHashMap], ["_texOut", []]];
_lo = +_lo;
private _magCount = {getNumber (configFile >> "CfgMagazines" >> _this >> "count") max 1};
private _magOf = {
    params ["_w", "_k"];
    if !(_w isEqualType [] && {count _w > _k}) exitWith {""};
    private _m = _w # _k;
    if (_m isEqualType [] && {count _m > 0}) then {_m # 0} else {""}
};
private _mainMags = {
    params ["_w"];
    private _all = (compatibleMagazines _w) apply {toLower _x};
    private _other = [];
    {
        if (_x != "this") then {_other append ((compatibleMagazines [_w, _x]) apply {toLower _x})};
    } forEach getArray (configFile >> "CfgWeapons" >> _w >> "muzzles");
    [_all - _other, _other]
};
private _takeMags = {
    params ["_w"];
    if (_w == "") exitWith {[0, 0, []]};
    ([_w] call _mainMags) params ["_main", "_other"];
    private _n1 = 0; private _n2 = 0; private _where = [];
    {
        private _ci = _x;
        private _c = _lo # _ci;
        if (_c isEqualType [] && {count _c > 1} && {(_c # 1) isEqualType []}) then {
            private _keep = [];
            {
                private _m = _x # 0;
                private _lm = if (_m isEqualType "") then {toLower _m} else {""};
                private _n = _x param [1, 1];
                if !(_n isEqualType 0) then {_n = 1};
                switch (true) do {
                    case (_lm != "" && {_lm in _main}): {_n1 = _n1 + _n; _where pushBackUnique _ci};
                    case (_lm != "" && {_lm in _other}): {_n2 = _n2 + _n; _where pushBackUnique _ci};
                    default {_keep pushBack _x};
                };
            } forEach (_c # 1);
            _c set [1, _keep];
        };
    } forEach [3, 4, 5];
    [_n1, _n2, _where]
};
private _putMags = {
    params ["_mags", "_where"];
    private _to = (_where + [4, 3, 5]) select {private _c = _lo # _x; _c isEqualType [] && {count _c > 0}};
    if (_to isEqualTo []) exitWith {};
    private _c = _lo # (_to # 0);
    if (count _c < 2 || {!((_c # 1) isEqualType [])}) then {_c set [1, []]};
    {
        _x params ["_m", "_n"];
        if (_m isEqualType "" && {_m != ""} && {_n isEqualType 0} && {_n > 0}) then {(_c # 1) pushBack [_m, _n, _m call _magCount]};
    } forEach _mags;
};
private _slotIdx = createHashMapFromArray [["primary", 0], ["secondary", 1], ["handgun", 2], ["uniform", 3], ["vest", 4], ["backpack", 5],
    ["headgear", 6], ["facewear", 7]];
private _defaultMags = createHashMapFromArray [["primary", 6], ["secondary", 2], ["handgun", 3]];

private _order = ["primary", "secondary", "handgun", "uniform", "vest", "backpack", "headgear", "facewear", "nvg"];
{
    private _slot = _x;
    private _pi = _pools findIf {(_x # 0) == _slot};
    if (_pi >= 0) then {
        private _pool = (_pools # _pi) # 1;
        if (count _pool > 0) then {
            private _k = _forced getOrDefault [_slot, -1];
            if (_k < 0 || {_k >= count _pool}) then {
                private _fw = [];
                {_fw pushBack _forEachIndex; _fw pushBack ((_x # 1) max 0.001)} forEach _pool;
                _k = selectRandomWeighted _fw;
            };
            private _e = (_pool # _k) # 0;
            switch (true) do {
                case (_slot in ["primary", "secondary", "handgun"]): {
                    private _i = _slotIdx get _slot;
                    private _old = _lo # _i;
                    private _oldCls = if (_old isEqualType [] && {count _old > 0} && {(_old # 0) isEqualType ""}) then {_old # 0} else {""};
                    if (_e isEqualType "") then {
                        _lo set [_i, []];
                        [_oldCls] call _takeMags;
                    } else {
                        private _w = +_e;
                        private _carry = _w param [7, []];
                        if !(_carry isEqualType []) then {_carry = []};
                        _w resize 7;
                        {if (isNil {_w # _x}) then {_w set [_x, [[], ""] select (_x in [1, 2, 3, 6])]}} forEach [1, 2, 3, 4, 5, 6];
                        private _m = [_w, 4] call _magOf;
                        if (_m == "") then {
                            _m = (compatibleMagazines (_w # 0)) param [0, ""];
                            if (_m != "") then {_w set [4, [_m, _m call _magCount]]};
                        };
                        if !(_oldCls == (_w # 0) && {count _carry == 0}) then {
                            ([_oldCls] call _takeMags) params ["_n1", "_n2", "_where"];
                            if (count _carry == 0) then {
                                if (_n1 == 0) then {_n1 = _defaultMags get _slot};
                                _carry = [[_m, _n1]];
                                private _gl = [_w, 5] call _magOf;
                                if (_gl != "") then {_carry pushBack [_gl, [3, _n2] select (_n2 > 0)]};
                            };
                            [_carry, _where] call _putMags;
                        };
                        _lo set [_i, _w];
                    };
                };
                case (_slot in ["uniform", "vest", "backpack"]): {
                    private _i = _slotIdx get _slot;
                    private _c = _lo # _i;
                    if (_e isEqualType []) then {
                        _texOut append ((_e param [1, []]) select {_x isEqualType [] && {count _x == 2}});
                        _e = _e param [0, ""];
                    };
                    if (_e == "") then {
                        _lo set [_i, []];
                    } else {
                        if (_c isEqualType [] && {count _c > 0}) then {_c set [0, _e]} else {_lo set [_i, [_e, []]]};
                    };
                };
                case (_slot == "nvg"): {
                    private _l = _lo # 9;
                    while {count _l < 6} do {_l pushBack ""};
                    _l set [5, _e];
                };
                default {_lo set [_slotIdx get _slot, _e]};
            };
        };
    };
} forEach _order;
_lo
