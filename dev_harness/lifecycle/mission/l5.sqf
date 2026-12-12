/*
    Author:
        Tim Beswick

    Description:
        Drives the two open capture proofs. handover requests a shutdown while a
        restart capture is open. cap keeps the object queue loaded until the
        capture deadline. Both builds log the same markers.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        [] execVM "l5.sqf"
*/
if (!isServer) exitWith {};

[] spawn {
    waitUntil { sleep 1; missionNamespace getVariable ["uksf_persistence_dataSaved", false] || time > 40 };
    private _mode = missionNamespace getVariable ["lc_l5", ""];
    private _box = createVehicle ["Box_NATO_Ammo_F", [3000, 3000, 0], [], 0, "CAN_COLLIDE"];
    if (!isNil "uksf_persistence_fnc_markObjectAsPersistent") then {
        [_box] call uksf_persistence_fnc_markObjectAsPersistent;
    };
    if (_mode == "cap") then {
        [{
            params ["_args"];
            _args params ["_box"];
            if (isNull _box) exitWith { [_this select 1] call CBA_fnc_removePerFrameHandler };
            for "_i" from 1 to 2000 do {
                uksf_persistence_saveObjectQueue pushBack _box;
            };
        }, 0, [_box]] call CBA_fnc_addPerFrameHandler;
    };
    private _lifecycle = !isNil "uksf_lifecycle_fnc_request";
    diag_log text format ["[LC-L5] start %1 lifecycle %2", _mode, _lifecycle];
    if (!_lifecycle) exitWith {
        if (_mode == "handover") then {
            ["restart"] call uksf_persistence_fnc_saveAndEndMission;
            call uksf_persistence_fnc_startShutdown;
            diag_log text "[LC-L5] old handover requested";
        } else {
            call uksf_persistence_fnc_startShutdown;
            diag_log text "[LC-L5] old cap requested";
        };
    };
    uksf_lifecycle_deadlines = createHashMapFromArray [
        ["admitStop", 1],
        ["freeze", 1],
        ["capture", 70],
        ["drain", 3],
        ["hold", 0],
        ["shutdown", 30]
    ];
    if (_mode == "handover") then {
        ["uksf_lifecycle_phase", {
            params ["_phase"];
            if (_phase isNotEqualTo "capture" || {missionNamespace getVariable ["lc_l5Upgraded", false]}) exitWith {};
            lc_l5Upgraded = true;
            ["shutdown"] call uksf_lifecycle_fnc_request;
            diag_log text "[LC-L5] shutdown during capture";
        }] call CBA_fnc_addEventHandler;
        ["restart"] call uksf_lifecycle_fnc_request;
    } else {
        ["shutdown"] call uksf_lifecycle_fnc_request;
    };
    private _until = diag_tickTime + 110;
    waitUntil {
        sleep 1;
        diag_tickTime > _until || { missionNamespace getVariable ["uksf_lifecycle_commandStarted", false] }
    };
    diag_log text format ["[LC-L5] done queue %1 skipped %2 phase %3", count uksf_persistence_saveObjectQueue, missionNamespace getVariable ["uksf_lifecycle_saveSkipped", false], missionNamespace getVariable ["uksf_lifecycle_phase", ""]];
};
