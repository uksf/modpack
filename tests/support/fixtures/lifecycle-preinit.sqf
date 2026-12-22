#define PREFIX lc
#define COMPONENT harness
#include "\x\cba\addons\main\script_macros_common.hpp"
lc_objects = 0;
lc_offset = 0;
lc_createOnce = false;
lc_markerProbe = false;
lc_savedHelipad = 0;
lc_freeze = 0;
lc_serverFreeze = 0;
lc_captureHold = 0;
lc_captureFreeze = 0;
lc_headlessClients = 1;
lc_vehicles = false;
lc_holdLoad = false;
lc_tokenProbe = false;
lc_stagingProbe = false;
lc_roundTrip = false;
lc_terminalSave = false;
lc_loadCancel = false;
lc_loadCancelNested = false;
call compile preprocessFileLineNumbers "actions\lcSettings.sqf";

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
addMissionEventHandler ["Ended", {
    params [["_endType", ""]];
    ["Ended", _endType] call lc_fnc_log;
}];

if (!isServer && {!hasInterface}) then {
    [{time > 5}, {["lc_ready", ["hc", "", profileName, clientOwner]] call CBA_fnc_serverEvent}] call CBA_fnc_waitUntilAndExecute;
};

if (hasInterface) then {
    [{!isNull player && {alive player} && {!(player isKindOf "HeadlessClient_F")}}, {
        [{
            ["ready", getPlayerUID player] call lc_fnc_log;
            ["lc_ready", ["client", getPlayerUID player, profileName]] call CBA_fnc_serverEvent;
        }, [], 5] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_waitUntilAndExecute;
    ["lc_seat", {
        params ["_vehicle"];
        player assignAsCargo _vehicle;
        player moveInCargo _vehicle;
    }] call CBA_fnc_addEventHandler;
    if (lc_tokenProbe) then {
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
};

if (hasInterface && {lc_roundTrip}) then {
    [{!isNull player}, {call compile preprocessFileLineNumbers "actions\roundtrip.sqf"}] call CBA_fnc_waitUntilAndExecute;
};

if (!isServer) exitWith {};

if (lc_terminalSave) then {call compile preprocessFileLineNumbers "actions\terminalsave.sqf"};
if (lc_loadCancel) then {call compile preprocessFileLineNumbers "actions\loadcancel.sqf"};
if (lc_captureFreeze > 0) then {call compile preprocessFileLineNumbers "actions\partialfreeze.sqf"};
if (lc_roundTrip) then {
    lc_fnc_roundTrip = compile preprocessFileLineNumbers "actions\roundtrip.sqf";
    lc_customSaved = [1.5, -0.000123, 12345.678, "quote "" and, comma", true, [1, [2, [3]]], createHashMapFromArray [["k", 1], ["n", [true, "x"]]]];
    ["lc_custom", {lc_customSaved}, {
        params ["_data"];
        lc_customLoaded = _data;
    }] call uksf_persistence_fnc_registerSerializer;
};

if (lc_holdLoad) then {
    uksf_persistence_cargoPending = uksf_persistence_cargoPending + 1;
    [] spawn {
        private _deadline = diag_tickTime + 180;
        waitUntil {
            sleep 0.1;
            (allPlayers findIf {(_x getVariable ["uksf_lifecycle_inPlay", false]) && {alive _x}}) >= 0 || {diag_tickTime >= _deadline}
        };
        private _index = allPlayers findIf {(_x getVariable ["uksf_lifecycle_inPlay", false]) && {alive _x}};
        private _spawned = if (_index >= 0) then {getPlayerUID (allPlayers select _index)} else {"none"};
        private _loaded = missionNamespace getVariable ["uksf_persistence_loaded", false];
        INFO_2("[LCLOAD] spawned %1 loaded %2",_spawned,_loaded);
        uksf_persistence_cargoPending = (uksf_persistence_cargoPending - 1) max 0;
        call uksf_persistence_fnc_loadReady;
    };
};

if (lc_stagingProbe) then {
    addMissionEventHandler ["HandleDisconnect", {
        params ["_unit", "", "_uid"];
        private _inPlay = _unit getVariable ["uksf_lifecycle_inPlay", false];
        private _admitted = ((missionNamespace getVariable ["uksf_lifecycle_admissions", createHashMap]) getOrDefault [_uid, []]) param [1, false];
        INFO_3("[LCSTAGE] disconnect %1 in-play %2 admitted %3",_uid,_inPlay,_admitted);
        false
    }];
    [] spawn {
        private _deadline = diag_tickTime + 180;
        waitUntil {
            sleep 0.1;
            (allPlayers findIf {(_x getVariable ["uksf_lifecycle_inPlay", false]) && {alive _x}}) >= 0 || {diag_tickTime >= _deadline}
        };
        private _index = allPlayers findIf {(_x getVariable ["uksf_lifecycle_inPlay", false]) && {alive _x}};
        if (_index >= 0) then {INFO_1("[LCSTAGE] spawned %1",getPlayerUID (allPlayers select _index))};
    };
};

["uksf_lifecycle_report", {
    params ["_participant", "_phase"];
    if (_participant isEqualTo "persistence" && {_phase isEqualTo "shutdown"}) then {
        lc_frameMax = lc_frameMax max (diag_tickTime - lc_frameLast);
        ["frame", format ["%1 %2", round diag_fps, round (lc_frameMax * 1000)]] call lc_fnc_log;
        ["shutdownSaveFinished"] call lc_fnc_log;
    };
}] call CBA_fnc_addEventHandler;
["uksf_api_missionEnding", {["missionEnding"] call lc_fnc_log}] call CBA_fnc_addEventHandler;
["lc_note", {
    params ["_event", ["_data", ""]];
    [_event, _data] call lc_fnc_log;
}] call CBA_fnc_addEventHandler;
["lc_ready", {
    params ["_role", "_uid", "_name", ["_owner", -1]];
    if (_role == "hc") then {lc_hcReady = true; lc_hcOwner = _owner} else {lc_clientReady = time};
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
    };
}, 0] call CBA_fnc_addPerFrameHandler;

lc_fnc_createObjects = {
    params ["_source"];
    if (!isNil "lc_objectsCreated") exitWith {};
    lc_objectsCreated = true;
    private _loaded = count ([uksf_persistence_persistentObjectsHash] call CBA_fnc_hashKeys);
    private _saved = count (uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []]);
    lc_savedCount = _saved;
    ["loaded", format ["%1 %2", _source, _loaded]] call lc_fnc_log;
    if (!lc_createOnce || {_saved == 0}) then {
        for "_i" from 0 to (lc_objects - 1) do {
            private _position = [3000 + (_i mod 20) * 6, 3000 + floor (_i / 20) * 6 + lc_offset, 0];
            private _box = createVehicle ["Box_NATO_Ammo_F", _position, [], 0, "CAN_COLLIDE"];
            [_box] call uksf_persistence_fnc_markObjectAsPersistent;
        };
        (createVehicle ["Box_NATO_Wps_F", [2998, 2991, 0], [], 0, "CAN_COLLIDE"]) setPosASL [2998.1234, 2991.5678, 5];
        if (lc_markerProbe) then {
            createVehicle ["Box_NATO_AmmoOrd_F", [3200, 3200, 0], [], 0, "CAN_COLLIDE"];
            private _scanMarker = createVehicle ["Land_HelipadEmpty_F", [3200, 3200, 0], [], 0, "CAN_COLLIDE"];
            _scanMarker setVariable ["uksf_persistence_excluded", true];
            ["uksf_persistence_addLogisticsMarker", _scanMarker] call CBA_fnc_localEvent;
        };
    };
    private _helipads = nearestObjects [[3004, 2995, 0], ["Land_HelipadEmpty_F"], 2];
    ["helipads", count _helipads] call lc_fnc_log;
    if (lc_savedHelipad > 0 && {_loaded < lc_objects}) then {
        [_helipads#0] call uksf_persistence_fnc_markObjectAsPersistent;
    };
    private _savedMarkers = (uksf_persistence_dataNamespace getVariable ["uksf_persistence_mapMarkers", []]) select {_x param [9, ""] == "LC Marker"};
    ["markers", str _savedMarkers] call lc_fnc_log;
    if (_savedMarkers isEqualTo []) then {
        private _marker = createMarker ["_USER_DEFINED #0/990/1", [3010.25, 2990.75]];
        _marker setMarkerType "hd_dot";
        _marker setMarkerColor "ColorRed";
        _marker setMarkerDir 42.5;
        _marker setMarkerText "LC Marker";
        ["uksf_persistence_markerCreated", [[_marker] call uksf_persistence_fnc_serializeMarker]] call CBA_fnc_serverEvent;
    };
    if (lc_captureFreeze > 0 && {_saved > 0}) then {
        [uksf_persistence_persistentObjectsHash, {
            if (typeOf _value isEqualTo "Box_NATO_Ammo_F") then {
                _value setVariable ["ace_cargo_customName", "partial-save-changed"];
            };
        }] call CBA_fnc_hashEachPair;
    };
    if (lc_roundTrip) then {[_saved] call lc_fnc_roundTrip};
    ["ready", count ([uksf_persistence_persistentObjectsHash] call CBA_fnc_hashKeys)] call lc_fnc_log;
};

if (lc_captureHold > 0) then {
    ["uksf_lifecycle_phase", {
        params ["_phase"];
        if (_phase isNotEqualTo "capture") exitWith {
            if ("harnessHold" in uksf_lifecycle_participants) then {
                ["uksf_lifecycle_report", ["harnessHold", _phase, "done", ""]] call CBA_fnc_serverEvent;
            };
        };
        uksf_lifecycle_participants pushBackUnique "harnessHold";
        [{
            ["uksf_lifecycle_report", ["harnessHold", "capture", "done", ""]] call CBA_fnc_serverEvent;
        }, [], lc_captureHold] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_addEventHandler;
};

if (lc_vehicles) then {
    [{!isNil "lc_clientReady" && {time > lc_clientReady + 20} && {!isNil "lc_objectsCreated"}}, {
        private _player = (allPlayers select {!(_x isKindOf "HeadlessClient_F") && {alive _x}}) select 0;
        private _base = nearestObject [[3040, 2970, 0], "B_MRAP_01_F"];
        private _driven = nearestObject [[3100, 3060, 0], "B_LSV_01_unarmed_F"];
        ["lc_seat", [_base], _player] call CBA_fnc_targetEvent;
        _driven setPos [3050, 2950, 0];
        ["uksf_persistence_addLogisticsMarker", createVehicle ["Land_HelipadEmpty_F", [3050, 2945, 0], [], 0, "CAN_COLLIDE"]] call CBA_fnc_localEvent;
        [{
            params ["_player", "_base", "_driven"];
            ["vehicles", format ["%1 %2 %3", typeOf vehicle _player, _base getVariable ["uksf_persistence_persistenceID", ""] == "", round (_driven distance2D [3100, 3060])]] call lc_fnc_log;
        }, [_player, _base, _driven], 10] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_waitUntilAndExecute;
};

["uksf_persistence_loadingFinished", {["event"] call lc_fnc_createObjects}] call CBA_fnc_addEventHandler;
[{["timeout"] call lc_fnc_createObjects}, [], 45] call CBA_fnc_waitAndExecute;
