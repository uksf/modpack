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
        call compile preprocessFileLineNumbers "open.sqf"
*/
if (!isServer || {missionNamespace getVariable ["lc_openStarted", false]}) exitWith {};
lc_openStarted = true;
diag_log text "[LC-OPEN] probe";

[{
    (allPlayers select { !(_x isKindOf "HeadlessClient_F") && { alive _x } }) isNotEqualTo []
}, {
    diag_log text "[LC-OPEN] old event";
    ["uksf_persistence_shutdownStarted"] call CBA_fnc_globalEvent;
    [{
        diag_log text "[LC-OPEN] old-event-clear";
    }, [], 8] call CBA_fnc_waitAndExecute;
}] call CBA_fnc_waitUntilAndExecute;
