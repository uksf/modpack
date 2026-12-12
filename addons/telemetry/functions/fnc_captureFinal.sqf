#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one resting pose after a kill, then the caller removes the object from the rings.
    Parameter(s):
        0: Object <OBJECT>
    Return Value:
        None
    Example:
        [_unit] call uksf_telemetry_fnc_captureFinal
*/
params ["_unit"];
private _entry = [_unit, 0, -1, "", -1, []];
{
    private _found = (_x select 0) findIf {(_x select 0) isEqualTo _unit};
    if (_found >= 0) exitWith {_entry = (_x select 0) select _found};
} forEach GVAR(captureRings);
private _utc = systemTimeUTC;
private _stamp = [(_utc select 3) * 3600 + (_utc select 4) * 60 + (_utc select 5), _utc select 6];
if (_unit isKindOf "CAManBase" && {!isNull objectParent _unit}) exitWith {
    [_entry, diag_tickTime, _stamp, true] call FUNC(captureMounted);
};
[0, [_unit, 0] call FUNC(captureFields), _stamp] call FUNC(eventEmit);
