#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write a sample when its compare key changes, and at least every five seconds.
        A skipped sample is kept with its kind and written first on the next change, so the change keeps its anchor.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Fields <ARRAY>
        2: Time <NUMBER>
        3: Stamp <ARRAY>
        4: Compare key <STRING>
        5: Kind <NUMBER>
    Return Value:
        Whether the compare key changed <BOOL>
    Example:
        [_entry, _fields, diag_tickTime, _stamp, _compare, 0] call uksf_telemetry_fnc_captureSample
*/
params ["_entry", "_fields", "_now", "_stamp", "_compare", "_kind"];
private _changed = _compare isNotEqualTo (_entry select 3);
if (!_changed && {_now - (_entry select 4) < 5}) exitWith {
    _entry set [5, [_kind, _fields, _stamp]];
    false
};
PROFILE_START(emit)
if (_changed && {(_entry select 5) isNotEqualTo []}) then {
    (_entry select 5) params ["_anchorKind", "_anchorFields", "_anchorStamp"];
    [_anchorKind, _anchorFields, _anchorStamp] call FUNC(eventEmit);
};
[_kind, _fields, _stamp] call FUNC(eventEmit);
PROFILE_STOP(emit)
_entry set [3, _compare];
_entry set [4, _now];
_entry set [5, []];
_changed
