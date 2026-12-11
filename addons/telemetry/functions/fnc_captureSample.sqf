#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a sample when its compare key changes, and at least every five seconds.
        A skipped sample is written first so a later change keeps its anchor.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Fields <ARRAY>
        2: Time <NUMBER>
        3: Stamp <ARRAY>
        4: Compare key <STRING>
        5: Kind <NUMBER>
    Return Value:
        None
    Example:
        [_entry, _fields, diag_tickTime, _stamp] call uksf_telemetry_fnc_captureSample
*/
params ["_entry", "_fields", "_now", "_stamp", ["_compare", ""], ["_kind", 0]];
if (_compare isEqualTo "") then {
    isNil {
        toFixed 4;
        _compare = str (_fields select [0, (count _fields) - 1]);
        toFixed -1;
    };
};
if (_compare isEqualTo (_entry select 3) && {_now - (_entry select 4) < 5}) exitWith {
    _entry set [5, [_fields, _stamp]];
};
if (_compare isNotEqualTo (_entry select 3) && {(_entry select 5) isNotEqualTo []}) then {
    (_entry select 5) params ["_anchorFields", "_anchorStamp"];
    [_kind, _anchorFields, _anchorStamp] call FUNC(eventEmit);
};
[_kind, _fields, _stamp] call FUNC(eventEmit);
_entry set [3, _compare];
_entry set [4, _now];
_entry set [5, []];
