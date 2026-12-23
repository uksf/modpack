#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Registers radio debug providers with Zeus (rebro connections and full network)
        and the client data source for signal reporting.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_radios_fnc_registerDebugProviders
*/

private _fnc_clientGetter = {
    if (count GVAR(debugConnectionData) == 0) exitWith {[]};

    private _now = CBA_missionTime;
    private _staleKeys = [];
    {
        private _entry = GVAR(debugConnectionData) get _x;
        private _entryTime = _entry param [4, 0];
        if (_now - _entryTime > 1.5) then { _staleKeys pushBack _x };
    } forEach keys GVAR(debugConnectionData);
    { GVAR(debugConnectionData) deleteAt _x } forEach _staleKeys;

    if (count GVAR(debugConnectionData) == 0) exitWith {[]};

    +GVAR(debugConnectionData)
};
private _fnc_onStart = {
    GVAR(debugReportingEnabled) = true;
    GVAR(debugConnectionData) = createHashMap;
    GVAR(debugReportingNextUpdate) = createHashMap;
};
private _fnc_onStop = {
    GVAR(debugReportingEnabled) = false;
    GVAR(debugConnectionData) = createHashMap;
    GVAR(debugReportingNextUpdate) = createHashMap;
};

[QEGVAR(zeus,registerDebugClientSource), [QGVAR(signalData), _fnc_clientGetter, 1, _fnc_onStart, _fnc_onStop]] call CBA_fnc_localEvent;

call FUNC(registerRebroDebugProvider);
call FUNC(registerNetworkDebugProvider);
