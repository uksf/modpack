#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Open the local telemetry and start owner-local capture. A new admission invalidates any pending open, including when this open succeeds at once. A later admission for the same run and producer stores its token without reopening. Seal refuses a new open. An unresolved client spool path does not start capture and reports why.
    Parameter(s):
        0: Run identifier <STRING>
        1: Producer identifier <NUMBER>
        2: Producer role <STRING>
    Return Value:
        Whether capture started or the matching writer accepted the token <BOOL>
    Example:
        ["run", 1, "server"] call uksf_telemetry_fnc_captureStart
*/
params ["_runId", "_producerId", "_role"];
if (missionNamespace getVariable [QGVAR(sealStarted), false]) exitWith {false};
GVAR(openAdmission) = [];
if (missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {
    private _same = GVAR(runId) isEqualTo _runId && {GVAR(producerId) isEqualTo _producerId};
    if (_same) then {
        [_runId, _producerId] call FUNC(clientReady);
    };
    _same
};
private _result = "uksf" callExtension ["telemetryOpen", [_runId, _producerId, _role]];
if (_result isEqualType []) then {_result = _result select 0};
if (_result isEqualTo "error: busy" || {_result isEqualTo "error: timeout"}) exitWith {
    [_runId, _producerId, _role] call FUNC(captureRetry);
    false
};
if (_result isEqualTo "error: spool root") exitWith {
    if (hasInterface) then {
        [_producerId, "Telemetry spool path unresolved"] call FUNC(alertMissing);
    };
    false
};
if (_result isNotEqualTo "ok") exitWith {
    diag_log format ["[uksf_telemetry] capture open refused: %1", _result];
    false
};
GVAR(runId) = _runId;
GVAR(producerId) = _producerId;
GVAR(role) = _role;
GVAR(captureFrames) = [];
GVAR(captureRings) = [[[], 0.05], [[], 0.2], [[], 0.2]];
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
GVAR(captureNextAdopt) = 0;
GVAR(captureWatched) = [];
GVAR(captureProjectiles) = [];
GVAR(captureLastFlush) = diag_tickTime;
GVAR(captureLastWorld) = diag_tickTime;
GVAR(captureActive) = true;
call GVAR(captureRegisterEvents);
GVAR(captureCreatedHandler) = addMissionEventHandler ["EntityCreated", {params ["_unit"]; [_unit] call FUNC(captureTrack)}];
GVAR(captureRespawnedHandler) = addMissionEventHandler ["EntityRespawned", {call FUNC(captureRespawn)}];
{[_x] call FUNC(captureTrack)} forEach (allUnits + vehicles);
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
GVAR(captureEndedHandler) = addMissionEventHandler ["Ended", {
    if (isServer && {isNil QGVAR(missionEnded)}) then {
        GVAR(missionEnded) = true;
        [20, []] call FUNC(eventEmit);
    };
}];
[_runId, _producerId] call FUNC(clientReady);
if (_role isEqualTo "server" && {isServer}) then {
    call FUNC(admitConnected);
};
GVAR(captureFrameHandler) = addMissionEventHandler ["EachFrame", {
    call FUNC(captureFrame);
    call FUNC(captureWorld);
}];
true
