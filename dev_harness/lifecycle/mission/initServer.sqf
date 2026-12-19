call compile preprocessFileLineNumbers "settings.sqf";
if (missionNamespace getVariable ["lc_loadCancel", false]) then {
    call compile preprocessFileLineNumbers "loadcancel.sqf";
};
lc_fnc_roundTrip = compile preprocessFileLineNumbers "roundtrip.sqf";
lc_fnc_statsServer = compile preprocessFileLineNumbers "stats.sqf";
lc_fnc_statsParityServer = compile preprocessFileLineNumbers "statsparity.sqf";

lc_fnc_createObjects = {
    params ["_source"];
    if (!isNil "lc_objectsCreated") exitWith {};
    lc_objectsCreated = true;
    private _loaded = count ([uksf_persistence_persistentObjectsHash] call CBA_fnc_hashKeys);
    lc_loadedCount = _loaded;
    private _saved = count (uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []]);
    ["loaded", format ["%1 %2", _source, _loaded]] call lc_fnc_log;
    if (!lc_createOnce || {_saved == 0}) then {
        for "_i" from 0 to (lc_objects - 1) do {
            private _position = [3000 + (_i mod 20) * 6, 3000 + floor (_i / 20) * 6 + lc_offset, 0];
            private _box = createVehicle ["Box_NATO_Ammo_F", _position, [], 0, "CAN_COLLIDE"];
            [_box] call uksf_persistence_fnc_markObjectAsPersistent;
        };
        (createVehicle ["Box_NATO_Wps_F", [2998, 2991, 0], [], 0, "CAN_COLLIDE"]) setPosASL [2998.1234, 2991.5678, 5];
        if (missionNamespace getVariable ["lc_markerProbe", false]) then {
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
    if (lc_captureFreeze > 0 && {_loaded > 0}) then {
        [uksf_persistence_persistentObjectsHash, {
            if (typeOf _value isEqualTo "Box_NATO_Ammo_F") then {
                _value setVariable ["ace_cargo_customName", "partial-save-changed"];
            };
        }] call CBA_fnc_hashEachPair;
    };
    if (lc_roundTrip) then {[_saved] call lc_fnc_roundTrip};
    if (lc_stats) then {call lc_fnc_statsServer};
    if (lc_statsParity) then {call lc_fnc_statsParityServer};
    ["ready", count ([uksf_persistence_persistentObjectsHash] call CBA_fnc_hashKeys)] call lc_fnc_log;
};

if ((missionNamespace getVariable ["lc_captureHold", 0]) > 0) then {
    ["uksf_lifecycle_phase", {
        params ["_phase"];
        if (_phase isNotEqualTo "capture") exitWith {
            if ("harnessHold" in uksf_lifecycle_participants) then {
                ["report", ["harnessHold", _phase, "done"]] call uksf_lifecycle_fnc_phase;
            };
        };
        uksf_lifecycle_participants pushBackUnique "harnessHold";
        [{
            ["report", ["harnessHold", "capture", "done"]] call uksf_lifecycle_fnc_phase;
        }, [], lc_captureHold] call CBA_fnc_waitAndExecute;
    }] call CBA_fnc_addEventHandler;
};

if (lc_captureFreeze > 0) then {
    lc_fnc_partialPair = {
        private _queue = missionNamespace getVariable ["uksf_persistence_saveObjectQueue", []];
        private _next = missionNamespace getVariable ["uksf_persistence_saveObjectQueueIndex", 0];
        private _reached = (_queue select [0, _next]) findIf {typeOf _x isEqualTo "Box_NATO_Ammo_F"};
        private _unreached = (_queue select [_next]) findIf {typeOf _x isEqualTo "Box_NATO_Ammo_F"};
        if (_reached < 0 || {_unreached < 0}) exitWith {[]};
        [_queue select _reached, _queue select (_next + _unreached)]
    };
    lc_fnc_stillQueued = {
        params ["_object"];
        private _queue = missionNamespace getVariable ["uksf_persistence_saveObjectQueue", []];
        (_queue find _object) >= (missionNamespace getVariable ["uksf_persistence_saveObjectQueueIndex", 0])
    };
    [{(missionNamespace getVariable ["lc_loadedCount", 0]) > 0 && {(missionNamespace getVariable ["uksf_lifecycle_phase", ""]) isEqualTo "capture"} && {(call lc_fnc_partialPair) isNotEqualTo []}}, {
        private _pair = call lc_fnc_partialPair;
        ["partialIds", str (_pair apply {_x getVariable ["uksf_persistence_persistenceID", ""]})] call lc_fnc_log;
        [(uksf_lifecycle_phaseDeadlineAt + 1 - diag_tickTime) max 0] call lc_fnc_freeze;
        (["capturePastDeadline", format ["%1 %2 %3 %4", (diag_tickTime - uksf_lifecycle_phaseDeadlineAt) toFixed 3, uksf_lifecycle_phase, missionNamespace getVariable ["uksf_persistence_capturing", false], [_pair select 1] call lc_fnc_stillQueued]]) call lc_fnc_log;
    }] call CBA_fnc_waitUntilAndExecute;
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

if (missionNamespace getVariable ["lc_samplerRing", false]) then {
    call compile preprocessFileLineNumbers "samplerRing.sqf";
};

["uksf_persistence_loadingFinished", {["event"] call lc_fnc_createObjects}] call CBA_fnc_addEventHandler;
[{["timeout"] call lc_fnc_createObjects}, [], 45] call CBA_fnc_waitAndExecute;
