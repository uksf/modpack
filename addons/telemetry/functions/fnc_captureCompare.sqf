#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Compare key for a kind 0 pose. Aim is quantised to one degree; late is ignored.
    Parameter(s):
        0: Pose fields <ARRAY>
        1: Man aim is present <BOOL>
    Return Value:
        Compare key <STRING>
    Example:
        [_fields, true] call uksf_telemetry_fnc_captureCompare
*/
params ["_fields", "_man"];
private _key = "";
isNil {
    toFixed 4;
    if (_man) then {
        _key = str ((_fields select [0, 12]) + [[_fields select [12, 3]] call FUNC(aimKey)]);
    } else {
        _key = str (_fields select [0, (count _fields) - 1]);
    };
    toFixed -1;
};
_key
