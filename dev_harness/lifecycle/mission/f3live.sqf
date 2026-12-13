/*
    Author:
        Tim Beswick

    Description:
        Holds admission closed until a player is on the respawn screen, then
        opens it with the real loaded call. A lock run never opens admission.
        A reconnect run waits for the same UID on a new pending owner.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] execVM "f3live.sqf"
*/
if (!isServer) exitWith {};

[] spawn {
    private _fnc_set = {
        params ["_name", "_detail"];
        diag_log text format ["[LC-TEST] %1 %2", _name, _detail];
    };
    private _fnc_players = {
        allPlayers select {!(_x isKindOf "HeadlessClient_F")}
    };

    sleep 1;
    uksf_lifecycle_holdAdmission = true;
    [{
        params ["_args", "_idPFH"];
        if !(missionNamespace getVariable ["uksf_lifecycle_holdAdmission", false]) exitWith {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
        };
        uksf_lifecycle_admitting = false;
    }, 0.2, []] call CBA_fnc_addPerFrameHandler;

    if (missionNamespace getVariable ["lc_f3lock", false]) exitWith {
        uksf_lifecycle_locked = true;
        ["h1-lock-set", ""] call _fnc_set;
        private _until = diag_tickTime + 180;
        waitUntil {
            sleep 1;
            diag_tickTime >= _until || {uksf_persistence_playDecided isNotEqualTo []}
        };
        sleep 2;
        uksf_lifecycle_holdAdmission = false;
        ["freeze"] call uksf_lifecycle_fnc_phase;
        ["h1-roster", str uksf_lifecycle_members] call _fnc_set;
        ["h1-admitted", str uksf_persistence_admittedUids] call _fnc_set;
        ["h1-locked-uids", str uksf_persistence_playDecided] call _fnc_set;
        diag_log text "[LC-TEST] DONE";
    };

    ["h1-admission-closed", ""] call _fnc_set;
    if (missionNamespace getVariable ["lc_f3reconnect", false]) then {
        private _firstDeadline = diag_tickTime + 240;
        waitUntil {
            sleep 0.5;
            diag_tickTime >= _firstDeadline || {uksf_persistence_playPending isNotEqualTo []}
        };
        if (uksf_persistence_playPending isEqualTo []) exitWith {
            ["reconnect-first", "false"] call _fnc_set;
        };
        private _first = +(uksf_persistence_playPending select 0);
        ["reconnect-first", str _first] call _fnc_set;
        private _secondDeadline = diag_tickTime + 300;
        waitUntil {
            sleep 0.5;
            diag_tickTime >= _secondDeadline || {
                uksf_persistence_playPending findIf {_x#0 isEqualTo _first#0 && {_x#1 isNotEqualTo _first#1}} >= 0
            }
        };
        private _secondIndex = uksf_persistence_playPending findIf {_x#0 isEqualTo _first#0 && {_x#1 isNotEqualTo _first#1}};
        ["reconnect-pending", str (_secondIndex >= 0)] call _fnc_set;
    };
    private _heldUntil = diag_tickTime + 180;
    waitUntil {
        sleep 1;
        diag_tickTime >= _heldUntil || { (call _fnc_players) findIf {!alive _x} >= 0 }
    };
    ["h1-held", str ((call _fnc_players) apply {[getPlayerUID _x, alive _x]})] call _fnc_set;
    uksf_lifecycle_holdAdmission = false;
    [] call uksf_lifecycle_fnc_loaded;
    private _spawnUntil = diag_tickTime + 40;
    waitUntil {
        sleep 0.5;
        diag_tickTime >= _spawnUntil || { (call _fnc_players) findIf {alive _x} >= 0 }
    };
    ["h1-spawned", str ((call _fnc_players) apply {[getPlayerUID _x, alive _x, _x getVariable ["uksf_persistence_admitted", false]]})] call _fnc_set;
    private _hcUntil = diag_tickTime + 120;
    waitUntil {
        sleep 1;
        if (diag_tickTime >= _hcUntil) exitWith {true};
        private _headless = allPlayers select {_x isKindOf "HeadlessClient_F"};
        if (_headless isEqualTo []) exitWith {false};
        private _known = uksf_telemetry_admitted getOrDefault [owner (_headless select 0), []];
        _known isNotEqualTo []
    };
    sleep 15;
    ["h2-machines", str (allPlayers apply {[getPlayerUID _x, typeOf _x]})] call _fnc_set;
    ["shutdown"] call uksf_lifecycle_fnc_request;
};
