/*
    Author:
        Tim Beswick

    Description:
        Fires the retired shutdown event after the player is ready, then logs
        when the window has closed. The runner starts the real shutdown only
        after that marker.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] execVM "open.sqf"
*/
if (!isServer) exitWith {};

[] spawn {
    waitUntil {
        sleep 1;
        time > 90 || { (allPlayers select { !(_x isKindOf "HeadlessClient_F") && { alive _x } }) isNotEqualTo [] }
    };
    private _players = allPlayers select { !(_x isKindOf "HeadlessClient_F") && { alive _x } };
    if (_players isEqualTo []) exitWith {
        diag_log text "[LC-OPEN] no player";
    };
    diag_log text "[LC-OPEN] old event";
    ["uksf_persistence_shutdownStarted"] call CBA_fnc_globalEvent;
    sleep 8;
    diag_log text "[LC-OPEN] old-event-clear";
};
