#define PREFIX lc
#define COMPONENT harness
#include "\x\cba\addons\main\script_macros_common.hpp"

lc_fnc_log = {
    params ["_event", ["_data", ""]];
    private _role = if (isServer) then {"server"} else {["hc", "client"] select hasInterface};
    private _text = if (_data isEqualType "") then {_data} else {str _data};
    private _tick = diag_tickTime toFixed 3;
    if (count _text <= 800) exitWith {
        INFO_4("[LC] %1 %2 %3 %4",_event,_role,_tick,_text);
    };
    private _parts = ceil (count _text / 800);
    for "_i" from 0 to (_parts - 1) do {
        private _part = _text select [_i * 800, 800];
        INFO_6("[LC] %1 %2 %3 #part %4 %5 |%6|",_event,_role,_tick,_i,_parts,_part);
    };
};

lc_fnc_start = {
    params ["_script"];
    [_script] spawn {
        params ["_script"];
        [] call compile preprocessFileLineNumbers format ["actions\%1.sqf", _script];
        ["scriptEnd", format ["%1 %2", _script, missionNamespace getVariable ["uksf_telemetry_runId", ""]]] call lc_fnc_log;
    };
    true
};

lc_fnc_cleanup = {
    private _fixtures = {
        (vehicles + allUnits + allDeadMen) select {
            !isNull _x && {!isPlayer _x} && {!(_x isKindOf "HeadlessClient_F")} && {(vehicleVarName _x) isNotEqualTo "arun_player_1"}
        }
    };
    {
        if !(_x isKindOf "HeadlessClient_F") then { [_x, objNull] remoteExecCall ["connectTerminalToUAV", _x] };
    } forEach allPlayers;
    { deleteVehicle _x } forEach (call _fixtures);
    private _deadline = diag_tickTime + 20;
    waitUntil { sleep 0.5; (call _fixtures) isEqualTo [] || {diag_tickTime >= _deadline} };
    { if (units _x isEqualTo [] && {local _x}) then { deleteGroup _x } } forEach allGroups;
    count (call _fixtures)
};

lc_fnc_cleanupSpawn = {
    params ["_tag"];
    [_tag] spawn {
        params ["_tag"];
        private _left = call lc_fnc_cleanup;
        ["cleanupDone", format ["%1 %2", _tag, _left]] call lc_fnc_log;
    };
    true
};

if (isServer) then {
    lc_clientReady = -1;
    ["lc_note", {
        params ["_event", ["_data", ""]];
        [_event, _data] call lc_fnc_log;
    }] call CBA_fnc_addEventHandler;
    ["lc_hcHere", {
        params ["_owner"];
        lc_hcOwner = _owner;
        publicVariable "lc_hcOwner";
        ["harnessHc", str _owner] call lc_fnc_log;
    }] call CBA_fnc_addEventHandler;
    ["lc_ready", {
        params ["_role", "_uid", "_name"];
        if (_role isEqualTo "client") then {lc_clientReady = time};
        ["remoteReady", format ["%1 %2 %3", _role, _uid, _name]] call lc_fnc_log;
    }] call CBA_fnc_addEventHandler;
    addMissionEventHandler ["MPEnded", {["MPEnded"] call lc_fnc_log}];
    addMissionEventHandler ["Ended", {["Ended", _this select 0] call lc_fnc_log}];
} else {
    if (hasInterface) then {
        ["CAManBase", "Respawn", {
            params ["_unit"];
            if (local _unit) then {lc_firstKit = [netId _unit, str (getUnitLoadout _unit)]};
        }] call CBA_fnc_addClassEventHandler;
    };
    if (!hasInterface) then {
        [{!isNil "arun_nonce"}, {
            ["lc_hcHere", [clientOwner]] call CBA_fnc_serverEvent;
        }] call CBA_fnc_waitUntilAndExecute;
    } else {
        [{!isNil "arun_nonce" && {!isNull player} && {alive player} && {isPlayer player}}, {
            if (worldName == "Altis") then {
                player setPosATL [14600, 16700, 0];
                player addEventHandler ["Respawn", { player setPosATL [14600, 16700, 0] }];
            };
            ["ready", getPlayerUID player] call lc_fnc_log;
            ["lc_ready", ["client", getPlayerUID player, profileName]] call CBA_fnc_serverEvent;
        }] call CBA_fnc_waitUntilAndExecute;
    };
};
