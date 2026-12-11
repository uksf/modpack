#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write changed samples, periodic keep-alives and movement anchors.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Sample fields <ARRAY>
        2: Monotonic sample time <NUMBER>
        3: UTC sample stamp <ARRAY>
    Return Value:
        None
    Example:
        [_entry, _fields, diag_tickTime, _stamp] call uksf_telemetry_fnc_captureSample
*/
params ["_entry", "_fields", "_now", "_stamp"];
private _state = "";
isNil {
    toFixed 4;
    _state = str (_fields select [0, 13]);
    toFixed -1;
};
private _lastState = _entry select 3;
private _lastWritten = _entry select 4;
private _skipped = _entry select 5;
if (_state isNotEqualTo _lastState || {_now - _lastWritten >= 5}) then {
    if (_state isNotEqualTo _lastState && {_skipped isNotEqualTo []}) then {
        [0, _skipped select 0, _skipped select 1] call FUNC(eventEmit);
    };
    [0, _fields, _stamp] call FUNC(eventEmit);
    _entry set [3, _state];
    _entry set [4, _now];
    _entry set [5, []];
} else {
    _entry set [5, [_fields, _stamp]];
};
