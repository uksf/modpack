#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Quantise a weapon-direction vector to whole degrees of azimuth and elevation.
    Parameter(s):
        0: Weapon direction <ARRAY>
    Return Value:
        Quantised aim key <STRING>
    Example:
        [_aim] call uksf_telemetry_fnc_aimKey
*/
params ["_aim"];
if ((vectorMagnitude _aim) < 0.001) exitWith {"0"};
private _azimuth = (_aim select 0) atan2 (_aim select 1);
private _elevation = asin (((_aim select 2) max -1) min 1);
str [round _azimuth, round _elevation]
