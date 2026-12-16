#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write weather, clock, frame-rate and UAV control rows on their own schedules. Rows use the sampler frame stamp.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureWorld
*/
private _now = diag_tickTime;
if (hasInterface && {_now >= (missionNamespace getVariable [QGVAR(captureNextControl), 0])}) then {
    GVAR(captureNextControl) = _now + 1;
    call FUNC(captureControl);
};
if (_now < (missionNamespace getVariable [QGVAR(captureNextWorld), 0])) exitWith {};
GVAR(captureNextWorld) = _now + 1;
if (_now >= (missionNamespace getVariable [QGVAR(captureNextFps), 0])) then {
    GVAR(captureNextFps) = _now + 10;
    [36, [diag_fps, diag_fpsMin], GVAR(captureFrameStamp)] call FUNC(eventEmit);
};
if (!isServer) exitWith {};
if (_now >= GVAR(captureNextWeather)) then {
    GVAR(captureNextWeather) = _now + 10;
    private _weather = [overcast, rain, fog, wind select 0, wind select 1];
    private _last = GVAR(lastWeather);
    private _weatherChanged = _last isEqualTo [];
    if (!_weatherChanged) then {
        {
            if (abs (_x - (_last select _forEachIndex)) >= 0.01) exitWith {_weatherChanged = true};
        } forEach _weather;
    };
    if (_weatherChanged) then {
        GVAR(lastWeather) = _weather;
        [19, _weather, GVAR(captureFrameStamp)] call FUNC(eventEmit);
    };
};
private _multiplier = timeMultiplier;
private _day = daytime;
private _predicted = (missionNamespace getVariable [QGVAR(timePredicted), _day]) + ((_now - (missionNamespace getVariable [QGVAR(timePredictedAt), _now])) / 3600 * (missionNamespace getVariable [QGVAR(timeMult), _multiplier]));
if (abs (_multiplier - (missionNamespace getVariable [QGVAR(timeMult), _multiplier])) > 0.001 || {abs (_day - _predicted) > (2 / 3600)}) then {
    private _date = date;
    [37, [_date select 0, _date select 1, _date select 2, _date select 3, _date select 4, _multiplier, _day], GVAR(captureFrameStamp)] call FUNC(eventEmit);
    GVAR(timePredicted) = _day;
    GVAR(timePredictedAt) = _now;
    GVAR(timeMult) = _multiplier;
};
