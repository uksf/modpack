#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sends the latest server and headless client FPS from the common FPS store to the API.
        Called every 5 seconds via PFH. The event is also the session heartbeat, so it is
        sent even when no headless client is present. Entries not updated for 10 seconds
        are left out, and entries not updated for 60 seconds are removed from the store.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_api_fnc_sendPerformance
*/

if (!isServer) exitWith {};

private _fpsStore = EGVAR(common,fpsStore);
private _timestamps = EGVAR(common,fpsStoreTimestamps);
private _now = CBA_missionTime;
private _staleThreshold = 10;

private _serverFps = (_fpsStore getOrDefault ["server", [floor diag_fps, "server"]])#0;
private _headlessClients = [];

{
    private _identifier = _x;
    if (_identifier isEqualTo "server") then { continue };

    private _lastUpdate = _timestamps getOrDefault [_identifier, 0];
    if (_now - _lastUpdate > _staleThreshold) then {
        if (_now - _lastUpdate > 60) then {
            _fpsStore deleteAt _identifier;
            _timestamps deleteAt _identifier;
        };
        continue;
    };

    (_fpsStore get _identifier) params ["_fps", "_type"];
    if (_type isNotEqualTo "hc") then { continue };

    _headlessClients pushBack createHashMapFromArray [
        ["name", _identifier],
        ["fps", _fps]
    ];
} forEach keys _fpsStore;

systemTimeUTC params ["_year", "_month", "_day", "_hour", "_minute", "_second"];

private _data = createHashMapFromArray [
    ["sessionId", GVAR(sessionId)],
    ["timestamp", format ["%1-%2-%3T%4:%5:%6Z",
        _year,
        [_month, 2] call CBA_fnc_formatNumber,
        [_day, 2] call CBA_fnc_formatNumber,
        [_hour, 2] call CBA_fnc_formatNumber,
        [_minute, 2] call CBA_fnc_formatNumber,
        [_second, 2] call CBA_fnc_formatNumber
    ]],
    ["server", _serverFps],
    ["headlessClients", _headlessClients]
];

["performance", _data] call FUNC(sendEvent);
