#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write the final pose of a dead object once it rests, without the change gate. The caller then untracks it.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Stamp <ARRAY>
    Return Value:
        None
    Example:
        [_entry, _stamp] call uksf_telemetry_fnc_captureFinal
*/
params ["_entry", "_stamp"];
private _unit = _entry select 0;
private _man = _entry select 12;
if (_man && {!isNull objectParent _unit}) exitWith {
    [_entry, diag_tickTime, _stamp, true] call FUNC(captureMounted);
};
[0, [_unit, 0, _man, _entry select 13] call FUNC(captureFields), _stamp] call FUNC(eventEmit);
