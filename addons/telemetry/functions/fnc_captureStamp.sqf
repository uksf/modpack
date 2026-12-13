#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        UTC stamp as year, month, day, seconds since midnight and milliseconds. A delayed sample keeps that date, so a reader does not guess midnight.
    Parameter(s):
        None
    Return Value:
        Stamp <ARRAY>
    Example:
        call uksf_telemetry_fnc_captureStamp
*/
private _utc = systemTimeUTC;
[_utc select 0, _utc select 1, _utc select 2, (_utc select 3) * 3600 + (_utc select 4) * 60 + (_utc select 5), _utc select 6]
