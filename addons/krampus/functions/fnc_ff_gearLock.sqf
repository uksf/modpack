#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Puts the designed loadout back if another script resets a new soldier's gear

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_gearLock
*/
params ["_u", "_want", ["_slots", []], ["_secs", 30], ["_base", ""], ["_skip", []]];
if (isNull _u || {!local _u} || {count _want < 10}) exitWith {};
private _id = (_u getVariable ["FF_gearLockId", 0]) + 1;
_u setVariable ["FF_gearLockId", _id];
if (isNil {_u getVariable "FF_lockEH"}) then {
    _u setVariable ["FF_lockEH", _u addEventHandler ["Fired", {(_this # 0) setVariable ["FF_lockOff", true]}]];
};
_skip = (_skip apply {toLower _x}) apply {["items", _x] select (_x != "nvg")};
if ((_skip findIf {_x in ["primary", "secondary", "handgun"]}) >= 0) then {_skip pushBack "contents"};
[_u, +_want, (_slots apply {toLower _x}) - _skip, _secs, _base, _skip, _id] spawn {
    params ["_u", "_want", "_slots", "_secs", "_base", "_skip", "_id"];
    private _idx = createHashMapFromArray [["primary", 0], ["secondary", 1], ["handgun", 2], ["uniform", 3], ["vest", 4], ["backpack", 5], ["headgear", 6], ["facewear", 7], ["binocular", 8], ["items", 9]];
    private _key = {
        params ["_l", "_s"];
        private _v = _l # (_idx get _s);
        if (_s in ["headgear", "facewear"]) exitWith {toLower _v};
        if (_s == "items") exitWith {private _a = (_v select {_x isEqualType "" && {_x != ""}}) apply {toLower _x}; _a sort true; str _a};
        if !(_v isEqualType [] && {count _v > 0}) exitWith {""};
        private _c = _v # 0;
        if !(_s in ["primary", "secondary", "handgun", "binocular"]) exitWith {toLower _c};
        private _b = [_c] call BIS_fnc_baseWeapon;
        if (_b != "") then {_c = _b};
        toLower str [_c, _v param [1, ""], _v param [2, ""], _v param [3, ""], _v param [6, ""]]
    };
    private _cnt = {
        params ["_l"];
        private _h = createHashMap;
        {
            {
                if ((_x # 0) isEqualType "") then {
                    private _n = _x param [1, 1];
                    if !(_n isEqualType 0) then {_n = 1};
                    _h set [toLower (_x # 0), (_h getOrDefault [toLower (_x # 0), 0]) + _n];
                };
            } forEach ((_l # _x) param [1, []]);
        } forEach [3, 4, 5];
        _h
    };
    private _def = if (_base != "" && {isClass (configFile >> "CfgVehicles" >> _base)}) then {getUnitLoadout _base} else {[]};
    private _reset = ["primary", "secondary", "handgun", "uniform", "vest", "backpack", "headgear"] - _skip;
    private _end = diag_tickTime + _secs;
    private _fixes = 0;
    private _contentsDone = false;
    while {diag_tickTime < _end && {_fixes < 8}} do {
        sleep 0.5;
        if (isNull _u || {!alive _u} || {!local _u} || {isPlayer _u} || {(_u getVariable ["FF_gearLockId", 0]) != _id}
            || {_u getVariable ["FF_lockOff", false]} || {behaviour _u == "COMBAT"}) exitWith {};
        private _cur = getUnitLoadout _u;
        private _fix = _slots select {_x != "contents" && {([_cur, _x] call _key) != ([_want, _x] call _key)}};
        if (count _def >= 10) then {
            {
                if !(_x in _fix) then {
                    private _c = [_cur, _x] call _key;
                    if (_c != ([_want, _x] call _key) && {_c == ([_def, _x] call _key)}) then {_fix pushBack _x};
                };
            } forEach _reset;
        };
        if (_fix isNotEqualTo []) then {
            {private _v = _want # (_idx get _x); _cur set [_idx get _x, if (_v isEqualType []) then {+_v} else {_v}]} forEach _fix;
            _u setUnitLoadout _cur;
            _fixes = _fixes + 1;
        } else {
            if (!_contentsDone && {"contents" in _slots}) then {
                private _has = [_cur] call _cnt;
                private _missing = [];
                {if (_y > (_has getOrDefault [_x, 0])) then {_missing pushBack [_x, _y - (_has getOrDefault [_x, 0])]}} forEach ([_want] call _cnt);
                if (_missing isNotEqualTo []) then {
                    _contentsDone = true;
                    _fixes = _fixes + 1;
                    {
                        _x params ["_c", "_n"];
                        for "_i" from 1 to _n do {
                            if (isClass (configFile >> "CfgMagazines" >> _c)) then {_u addMagazine _c} else {_u addItem _c};
                        };
                    } forEach _missing;
                };
            };
        };
    };
};
