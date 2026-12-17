#define PREFIX lc
#define COMPONENT load
#include "\x\cba\addons\main\script_macros_common.hpp"
call compile preprocessFileLineNumbers "settings.sqf";

if (missionNamespace getVariable ["lc_captureSpec", false]) then {
    createMarker ["cap_spec_existing", [14600, 16700]];
    "cap_spec_existing" setMarkerType "mil_dot";
    "cap_spec_existing" setMarkerText "existing";
};

if (missionNamespace getVariable ["lc_terminalSave", false]) then {
    call compile preprocessFileLineNumbers "terminalsave.sqf";
};

if (missionNamespace getVariable ["lc_holdLoad", false]) then {
    uksf_persistence_cargoPending = uksf_persistence_cargoPending + 1;
    [] spawn {
        private _deadline = diag_tickTime + 180;
        waitUntil {
            sleep 0.1;
            (allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}}) >= 0 || {diag_tickTime >= _deadline}
        };
        private _index = allPlayers findIf {(_x getVariable ["uksf_persistence_inPlay", false]) && {alive _x}};
        private _spawned = if (_index >= 0) then {getPlayerUID (allPlayers select _index)} else {"none"};
        private _loaded = missionNamespace getVariable ["uksf_persistence_loaded", false];
        INFO_2("[LCLOAD] spawned %1 loaded %2",_spawned,_loaded);
        uksf_persistence_cargoPending = (uksf_persistence_cargoPending - 1) max 0;
        call uksf_persistence_fnc_loadReady;
    };
};

if (!lc_roundTrip) exitWith {};

lc_customSaved = [1.5, -0.000123, 12345.678, "quote "" and, comma", true, [1, [2, [3]]], createHashMapFromArray [["k", 1], ["n", [true, "x"]]]];
["lc_custom", {lc_customSaved}, {
    params ["_data"];
    lc_customLoaded = _data;
}] call uksf_persistence_fnc_registerSerializer;
