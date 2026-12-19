#define PREFIX lc
#define COMPONENT harness
#include "\x\cba\addons\main\script_macros_common.hpp"
call compile preprocessFileLineNumbers "settings.sqf";
if (isServer) then {call compile preprocessFileLineNumbers "initServer.sqf"};
if ((missionNamespace getVariable ["lc_ownerCapture", false]) isEqualType []) then {[] spawn compile preprocessFileLineNumbers "ownercapture.sqf"};
if (missionNamespace getVariable ["lc_captureSpec", false]) then {[] spawn compile preprocessFileLineNumbers "capturespec.sqf"};
if (missionNamespace getVariable ["lc_captureLanes", false]) then {[] spawn compile preprocessFileLineNumbers "capturelanes.sqf"};
if (missionNamespace getVariable ["lc_captureObjects", false]) then {[] spawn compile preprocessFileLineNumbers "captureobjects.sqf"};
if (missionNamespace getVariable ["lc_captureHandoff", false]) then {[] spawn compile preprocessFileLineNumbers "capturehandoff.sqf"};
if (missionNamespace getVariable ["lc_captureSeat", false]) then {[] spawn compile preprocessFileLineNumbers "captureseat.sqf"};
if (missionNamespace getVariable ["lc_captureReturn", false]) then {[] spawn compile preprocessFileLineNumbers "capturereturn.sqf"};
if (missionNamespace getVariable ["lc_captureScriptedEnd", false]) then {[] spawn compile preprocessFileLineNumbers "capturescriptedend.sqf"};
if (missionNamespace getVariable ["lc_captureSettle", false]) then {[] spawn compile preprocessFileLineNumbers "capturesettle.sqf"};
if (missionNamespace getVariable ["lc_captureSwitch", false]) then {[] spawn compile preprocessFileLineNumbers "captureswitch.sqf"};
if (missionNamespace getVariable ["lc_captureOff", false]) then {[] spawn compile preprocessFileLineNumbers "captureoff.sqf"};
if (missionNamespace getVariable ["lc_captureMedical", false]) then {[] spawn compile preprocessFileLineNumbers "capturemedical.sqf"};
if (missionNamespace getVariable ["lc_captureRound", false]) then {[] spawn compile preprocessFileLineNumbers "captureround.sqf"};
if (missionNamespace getVariable ["lc_captureLoadout", false]) then {[] spawn compile preprocessFileLineNumbers "captureloadout.sqf"};
if (missionNamespace getVariable ["lc_capturePanel", false]) then {[] spawn compile preprocessFileLineNumbers "capturecosts.sqf"};
if (missionNamespace getVariable ["lc_stagingProbe", false]) then {[] spawn compile preprocessFileLineNumbers "staging.sqf"};
if (hasInterface && {missionNamespace getVariable ["lc_tokenProbe", false]}) then {
    [] spawn {
        private _previous = "";
        private _deadline = diag_tickTime + 300;
        waitUntil {
            private _status = "uksf" callExtension "telemetryStatus";
            private _state = if ((_status select [0, 1]) isEqualTo "[") then {(parseSimpleArray _status) param [13, "none"]} else {"unavailable"};
            if (_state isNotEqualTo _previous) then {
                private _runId = missionNamespace getVariable ["uksf_telemetry_runId", ""];
                private _producerId = missionNamespace getVariable ["uksf_telemetry_producerId", 0];
                INFO_3("[LCTOKEN] %1 %2 %3",_state,_runId,_producerId);
                _previous = _state;
            };
            sleep 0.05;
            _state isEqualTo "stored" || {diag_tickTime >= _deadline}
        };
    };
};

lc_fnc_freeze = {
    params ["_seconds"];
    ["freezeStart", _seconds] call lc_fnc_log;
    private _end = diag_tickTime + _seconds;
    for "_i" from 0 to 1e9 do {
        if (diag_tickTime >= _end) exitWith {};
    };
    ["freezeEnd"] call lc_fnc_log;
};

["uksf_lifecycle_phase", {
    params ["_phase"];
    if (_phase isEqualTo "capture" && {isServer} && {lc_serverFreeze > 0}) exitWith {
        [{[lc_serverFreeze] call lc_fnc_freeze}] call CBA_fnc_execNextFrame;
    };
    if (_phase isNotEqualTo "admitStop") exitWith {};
    if (isServer) then {
        lc_frameLast = diag_tickTime;
        lc_frameMax = 0;
    };
    ["shutdownStarted"] call lc_fnc_log;
    if (hasInterface && {lc_freeze > 0}) then {[lc_freeze] call lc_fnc_freeze};
}] call CBA_fnc_addEventHandler;

addMissionEventHandler ["MPEnded", {["MPEnded"] call lc_fnc_log}];
addMissionEventHandler ["Ended", {["Ended", _this select 0] call lc_fnc_log}];

if (isServer) then {
    ["uksf_lifecycle_report", {
        params ["_participant", "_phase"];
        if (_participant isEqualTo "persistence" && {_phase isEqualTo "shutdown"}) then {
            lc_frameMax = lc_frameMax max (diag_tickTime - lc_frameLast);
            ["frame", format ["%1 %2", round diag_fps, round (lc_frameMax * 1000)]] call lc_fnc_log;
            ["shutdownSaveFinished"] call lc_fnc_log;
        };
    }] call CBA_fnc_addEventHandler;
    ["uksf_api_missionEnding", {["missionEnding"] call lc_fnc_log}] call CBA_fnc_addEventHandler;
    ["lc_hcPing", {
        params ["_name", "_time", "_state", "_owner", "_ui"];
        if (diag_tickTime >= (missionNamespace getVariable ["lc_hcPingReport", 0])) then {
            lc_hcPingReport = diag_tickTime + 20;
            ["hcPing", format ["%1 %2 %3 %4 %5", _name, _time, _state, _owner, _ui]] call lc_fnc_log;
        };
        if (_time > 5 && {!_ui}) then {
            lc_hcOwner = _owner;
            ["lc_ready", ["hc", "", _name]] call CBA_fnc_localEvent;
        };
    }] call CBA_fnc_addEventHandler;
    ["lc_note", {
        params ["_event", ["_data", ""]];
        [_event, _data] call lc_fnc_log;
    }] call CBA_fnc_addEventHandler;
    ["lc_ready", {
        params ["_role", "_uid", "_name"];
        if (isNil "lc_hcNamesReady") then {lc_hcNamesReady = []};
        if (_role == "hc" && {_name in lc_hcNamesReady}) exitWith {};
        if (_role == "hc") then {lc_hcNamesReady pushBack _name; lc_hcReady = true} else {lc_clientReady = time};
        ["remoteReady", format ["%1 %2 %3", _role, _uid, _name]] call lc_fnc_log;
    }] call CBA_fnc_addEventHandler;
    addMissionEventHandler ["PlayerConnected", {
        params ["", "_uid", "_name", "", "_owner"];
        ["playerConnected", format ["%1 %2 %3", _uid, _owner, _name]] call lc_fnc_log;
    }];
    addMissionEventHandler ["PlayerDisconnected", {
        params ["", "_uid", "_name", "", "_owner"];
        ["playerDisconnected", format ["%1 %2 %3", _uid, _owner, _name]] call lc_fnc_log;
    }];
    lc_frameLast = diag_tickTime;
    lc_frameMax = 0;
    lc_frameReport = diag_tickTime + 2;
    [{
        private _now = diag_tickTime;
        lc_frameMax = lc_frameMax max (_now - lc_frameLast);
        lc_frameLast = _now;
        if (_now >= lc_frameReport) then {
            ["frame", format ["%1 %2", round diag_fps, round (lc_frameMax * 1000)]] call lc_fnc_log;
            lc_frameMax = 0;
            lc_frameReport = _now + 2;
            if (count (missionNamespace getVariable ["lc_hcNamesReady", []]) < lc_headlessClients) then {
                private _targets = ((allUsers apply {getUserInfo _x}) select {_x select 7}) apply {_x select 1};
                {_targets pushBackUnique owner _x} forEach ((entities "HeadlessClient_F") select {isPlayer _x});
                if (_now >= (missionNamespace getVariable ["lc_usersReport", 0])) then {
                    lc_usersReport = _now + 20;
                    ["users", str [_targets, allUsers apply {private _i = getUserInfo _x; (_i select [1, 7]) + [typeOf (_i select 10), alive (_i select 10)]}]] call lc_fnc_log;
                };
                {
                    [{["lc_hcPing", [profileName, time, getClientStateNumber, clientOwner, hasInterface]] call CBA_fnc_serverEvent}] remoteExecCall ["call", _x];
                } forEach _targets;
            };
        };
    }, 0] call CBA_fnc_addPerFrameHandler;
};

if (hasInterface) then {
    [{!isNull player && {alive player} && {!(player isKindOf "HeadlessClient_F")}}, {
        [{
            ["ready", getPlayerUID player] call lc_fnc_log;
            ["lc_ready", ["client", getPlayerUID player, profileName]] call CBA_fnc_serverEvent;
        }, [], 5] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_waitUntilAndExecute;
};

if (hasInterface) then {
    ["lc_seat", {
        params ["_vehicle"];
        player assignAsCargo _vehicle;
        player moveInCargo _vehicle;
    }] call CBA_fnc_addEventHandler;
};

if (hasInterface && {lc_roundTrip}) then {call compile preprocessFileLineNumbers "roundtrip.sqf"};
if (!isServer && {lc_stats}) then {call compile preprocessFileLineNumbers "stats.sqf"};
if (!isServer && {lc_statsParity}) then {call compile preprocessFileLineNumbers "statsparity.sqf"};
if (lc_uavStats) then {call compile preprocessFileLineNumbers "uavstats.sqf"};
if (lc_uavLaser) then {call compile preprocessFileLineNumbers "uavlaser.sqf"};
