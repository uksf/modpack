#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Open the local telemetry and start owner-local capture. A call while capture runs for the same run and producer answers ok without reopening. Seal refuses a new open. An unresolved client spool path does not start capture and reports why. The caller retries a busy open.
        While the writer starts, the call answers pending and a per-frame handler polls telemetryStatus every quarter second. When the writer is open, capture starts and a client or headless client reports it with an immediate hello. When it fails, the failure is logged and capture does not start.
        Every local entity present at start is claimed with kind 12, because another producer may have sampled it before it moved here.
        A mission that ends while capture runs, through Ended or MPEnded, stops capture with its final synchronous handoff and asks the extension to seal once.
    Parameter(s):
        0: Run identifier <STRING>
        1: Producer identifier <NUMBER>
        2: Producer role <STRING>
    Return Value:
        ok when capture runs for this run and producer, pending while the writer starts, otherwise the refusal <STRING>
    Example:
        ["run", 1, "server"] call uksf_telemetry_fnc_captureStart
*/
params ["_runId", "_producerId", "_role"];
if (GVAR(sealStarted)) exitWith {"error: sealed"};
if (GVAR(captureActive)) exitWith {
    ["error: other run", "ok"] select (GVAR(runId) isEqualTo _runId && {GVAR(producerId) isEqualTo _producerId})
};
private _opening = missionNamespace getVariable [QGVAR(captureOpening), []];
if (_opening isNotEqualTo []) exitWith {
    ["error: other run", "pending"] select (_opening isEqualTo [_runId, _producerId])
};
private _result = ["telemetryOpen", [_runId, _producerId, _role]] call FUNC(admitExtension);
if (_result isEqualTo "error: busy") exitWith {_result};
if (_result isEqualTo "pending") exitWith {
    GVAR(captureOpening) = [_runId, _producerId];
    [{
        params ["_args", "_idPFH"];
        private _status = ["telemetryStatus", []] call FUNC(admitExtension);
        private _state = if ((_status select [0, 1]) == "[") then {(parseSimpleArray _status) param [0, ""]} else {""};
        if (_state isEqualTo "starting") exitWith {};
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        GVAR(captureOpening) = [];
        if (_state isEqualTo "open") exitWith {
            if ((_args call FUNC(captureStart)) isEqualTo "ok" && {!isServer}) then {
                call FUNC(clientHello);
            };
        };
        ERROR_1("capture open failed: writer %1",_state);
    }, 0.25, [_runId, _producerId, _role]] call CBA_fnc_addPerFrameHandler;
    _result
};
if (_result isEqualTo "error: spool root") exitWith {
    if (hasInterface) then {
        [_producerId, "Telemetry spool path unresolved"] call FUNC(alertMissing);
    };
    _result
};
if (_result isNotEqualTo "ok") exitWith {
    ERROR_1("capture open refused: %1",_result);
    _result
};
GVAR(runId) = _runId;
GVAR(producerId) = _producerId;
GVAR(role) = _role;
GVAR(captureChunks) = [];
GVAR(captureChunk) = [];
GVAR(captureChunkRows) = 0;
GVAR(captureChunkStamp) = [];
GVAR(captureChunkBytes) = 0;
GVAR(captureRings) = [[[], 0.05], [[], 0.2], [[], 1], [[], 0.4], [[], 1]];
GVAR(droppedSeen) = "0";
GVAR(controlState) = [0, ""];
GVAR(shotSeq) = 0;
GVAR(captureClasses) = createHashMap;
GVAR(timeMult) = timeMultiplier;
GVAR(timePredicted) = daytime;
GVAR(timePredictedAt) = diag_tickTime;
GVAR(captureNextWorld) = diag_tickTime;
GVAR(captureNextWeather) = diag_tickTime;
GVAR(lastWeather) = [];
GVAR(captureNextFps) = diag_tickTime + 10;
GVAR(captureNextControl) = diag_tickTime;
GVAR(captureWatched) = createHashMap;
GVAR(capturePending) = createHashMap;
GVAR(captureWatchNext) = 0;
GVAR(captureProjectiles) = [];
GVAR(captureProjectilesDue) = 0;
GVAR(captureAmmoTracked) = createHashMap;
GVAR(captureLastFlush) = diag_tickTime;
GVAR(captureActive) = true;
call FUNC(captureRegisterEvents);
GVAR(captureCreatedHandler) = addMissionEventHandler ["EntityCreated", {params ["_unit"]; [_unit] call FUNC(captureTrack)}];
GVAR(captureRespawnedHandler) = addMissionEventHandler ["EntityRespawned", {call FUNC(captureRespawn)}];
{[_x, true] call FUNC(captureTrack)} forEach (allUnits + vehicles);
GVAR(captureWorldHandlers) = [];
if (_role isEqualTo "server") then {
    [26, [_producerId, clientOwner, "", "__SERVER__", "server"]] call FUNC(eventEmit);
};
if (hasInterface) then {
    GVAR(captureZeusHandler) = ["unit", {
        params ["_newUnit"];
        if (isNull _newUnit) exitWith {};
        if (_newUnit isEqualTo player) then {
            if (!isNil QGVAR(zeusControlledId)) then {
                [28, [netId player, GVAR(zeusControlledId), 0]] call FUNC(eventEmit);
                GVAR(zeusControlledId) = nil;
            };
        } else {
            GVAR(zeusControlledId) = netId _newUnit;
            [28, [netId player, GVAR(zeusControlledId), 1]] call FUNC(eventEmit);
        };
    }] call CBA_fnc_addPlayerEventHandler;
};
if (isServer) then {
    private _date = date;
    private _author = "";
    if (isText (missionConfigFile >> "author")) then {_author = getText (missionConfigFile >> "author")};
    [18, [worldName, missionName, _author, _date select 0, _date select 1, _date select 2, _date select 3, _date select 4, timeMultiplier, daytime]] call FUNC(eventEmit);
    call FUNC(captureMarkers);
    private _handler = addMissionEventHandler ["BuildingChanged", {
        params ["_oldObject", "_newObject", "_isRuin"];
        private _position = if (isNull _newObject) then {[0, 0, 0]} else {getPosASL _newObject};
        [24, [netId _oldObject, netId _newObject, typeOf _oldObject, typeOf _newObject, [0, 1] select _isRuin] + _position] call FUNC(eventEmit);
        [typeOf _oldObject, "CfgVehicles"] call FUNC(captureClass);
        [typeOf _newObject, "CfgVehicles"] call FUNC(captureClass);
    }];
    GVAR(captureWorldHandlers) pushBack ["BuildingChanged", _handler];
};
{
    GVAR(captureWorldHandlers) pushBack [_x, addMissionEventHandler [_x, {
        call FUNC(captureStop);
        "uksf" callExtension ["telemetrySeal", []];
    }]];
} forEach ["Ended", "MPEnded"];
GVAR(captureFrameHandler) = addMissionEventHandler ["EachFrame", {
    call FUNC(captureFrame);
    call FUNC(captureWorld);
}];
"ok"
