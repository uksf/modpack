#define PREFIX lc
#define COMPONENT save
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};

lc_terminalValue = "before-capture";
["lc_terminal", {lc_terminalValue}, {}] call uksf_persistence_fnc_registerSerializer;

lc_fnc_saveRecord = {
    [[3000.5, 3000.5, 0], ["", "", -1], 0, "", [], 0, [], false, [], [], [false]]
};

[] spawn {
    waitUntil { !isNil "uksf_persistence_dataNamespace" && {missionNamespace getVariable ["uksf_persistence_loaded", false]} };
    if (isNil "uksf_persistence_playerUids") then {uksf_persistence_playerUids = []};
    uksf_persistence_playerUids pushBackUnique "storeduid00000001";
    uksf_persistence_dataNamespace setVariable ["storeduid00000001", call lc_fnc_saveRecord];
};

["uksf_lifecycle_phase", {
    params ["_phase"];
    if (_phase isEqualTo "freeze") then {
        private _late = (createGroup west) createUnit ["B_Soldier_F", [3100, 3100, 0], [], 0, "NONE"];
        [_late, 0, "lateuid0000000001", "late"] call uksf_persistence_fnc_handleDisconnect;
        deleteVehicle _late;
    };
    if (_phase isNotEqualTo "capture") exitWith {};
    [] spawn {
        waitUntil { missionNamespace getVariable ["uksf_persistence_staged", false] };
        lc_terminalValue = "mutated-after-capture";
        uksf_persistence_dataNamespace setVariable ["lc_terminal", "mutated-after-capture"];
        uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", []];
        {
            uksf_persistence_dataNamespace setVariable [_x, [[1.5, 1.5, 0], [], 0, "mutated-after-capture", [], 1, [], true, [], [], [false]]];
        } forEach uksf_persistence_playerUids;
        INFO("[LC-SAVE] mutated");
    };
}] call CBA_fnc_addEventHandler;

["uksf_lifecycle_report", {
    params ["_name", "_phase", "_result", "_detail"];
    if (_name isNotEqualTo "persistence" || {_phase isNotEqualTo "shutdown"} || {_result isNotEqualTo "working"} || {_detail isNotEqualTo "submitted"}) exitWith {};
    private _profile = str (profileNamespace getVariable [uksf_persistence_key, ""]);
    INFO_4("[LC-SAVE] profile mutated=%1 late=%2 stored=%3 bytes=%4","mutated-after-capture" in _profile,"lateuid0000000001" in _profile,"storeduid00000001" in _profile,count _profile);
}] call CBA_fnc_addEventHandler;
