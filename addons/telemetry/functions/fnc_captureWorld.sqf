#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write weather, clock, frame-rate, UAV control and door rows on their own schedules. The weather, fps, control and doors areas skip their rows while they are off. Rows use the sampler frame stamp.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureWorld
*/
private _now = diag_tickTime;
if (hasInterface && {!("control" in GVAR(disabledAreas))} && {_now >= GVAR(captureNextControl)}) then {
    COST_START
    GVAR(captureNextControl) = _now + 1;
    call FUNC(captureControl);
    COST_END("control")
};
if (_now < GVAR(captureNextWorld)) exitWith {};
GVAR(captureNextWorld) = _now + 1;
if (!("fps" in GVAR(disabledAreas)) && {_now >= GVAR(captureNextFps)}) then {
    COST_START
    GVAR(captureNextFps) = _now + 10;
    [36, [diag_fps, diag_fpsMin], GVAR(captureFrameStamp)] call FUNC(eventEmit);
    COST_END("fps")
};
if (hasInterface && {!("doors" in GVAR(disabledAreas))}) then {
    COST_START
    call FUNC(captureDoors);
    COST_END("doors")
};
if (!isServer) exitWith {};
if (!("weather" in GVAR(disabledAreas)) && {_now >= GVAR(captureNextWeather)}) then {
    COST_START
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
    COST_END("weather")
};
private _multiplier = timeMultiplier;
private _day = daytime;
private _predicted = GVAR(timePredicted) + ((_now - GVAR(timePredictedAt)) / 3600 * GVAR(timeMult));
if (abs (_multiplier - GVAR(timeMult)) > 0.001 || {abs (_day - _predicted) > (2 / 3600)}) then {
    private _date = date;
    [37, [_date select 0, _date select 1, _date select 2, _date select 3, _date select 4, _multiplier, _day], GVAR(captureFrameStamp)] call FUNC(eventEmit);
    GVAR(timePredicted) = _day;
    GVAR(timePredictedAt) = _now;
    GVAR(timeMult) = _multiplier;
};
