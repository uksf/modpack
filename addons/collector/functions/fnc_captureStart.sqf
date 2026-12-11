#include "\u\uksf\addons\collector\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Open the local collector and start owner-local capture.
    Parameter(s):
        0: Run identifier <STRING>
        1: Producer identifier <NUMBER>
        2: Producer role <STRING>
    Return Value:
        Whether capture started <BOOL>
    Example:
        ["run", 1, "server"] call uksf_collector_fnc_captureStart
*/
params ["_runId", "_producerId", "_role"];
if (missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {false};
private _result = "uksf" callExtension ["collectOpen", [_runId, _producerId, _role]];
if (_result isEqualType []) then {_result = _result select 0};
if (_result isNotEqualTo "ok") exitWith {false};
GVAR(runId) = _runId;
GVAR(producerId) = _producerId;
GVAR(role) = _role;
GVAR(captureFrames) = [];
GVAR(captureRings) = [[[], 0.05], [[], 0.2]];
GVAR(captureWatched) = [];
GVAR(captureProjectiles) = [];
GVAR(captureLastFlush) = diag_tickTime;
GVAR(captureLastWorld) = diag_tickTime;
GVAR(captureActive) = true;
call GVAR(captureRegisterEvents);
GVAR(captureCreatedHandler) = addMissionEventHandler ["EntityCreated", {params ["_unit"]; [_unit] call FUNC(captureTrack)}];
GVAR(captureRespawnedHandler) = addMissionEventHandler ["EntityRespawned", {params ["_unit"]; [_unit] call FUNC(captureTrack)}];
{[_x] call FUNC(captureTrack)} forEach (allUnits + vehicles);
GVAR(captureWorldHandlers) = [];
if (isServer) then {
    [18, [worldName, date select 0, date select 1, date select 2, date select 3, date select 4]] call FUNC(eventEmit);
    {
        private _event = _x;
        private _handler = addMissionEventHandler [_event, {
            params ["_marker"];
            private _kind = switch (_thisEvent) do {case "MarkerCreated": {21}; case "MarkerUpdated": {22}; default {23}};
            if (_kind isEqualTo 23) exitWith {[23, [_marker]] call FUNC(eventEmit)};
            [_kind, [_marker, markerType _marker, markerShape _marker, markerColor _marker, markerText _marker] + markerPos _marker] call FUNC(eventEmit);
        }];
        GVAR(captureWorldHandlers) pushBack [_event, _handler];
    } forEach ["MarkerCreated", "MarkerUpdated", "MarkerDeleted"];
    private _handler = addMissionEventHandler ["BuildingChanged", {
        params ["_oldObject", "_newObject", "_isRuin"];
        [24, [netId _oldObject, netId _newObject, typeOf _oldObject, typeOf _newObject, [0, 1] select _isRuin] + getPosASL _newObject] call FUNC(eventEmit);
    }];
    GVAR(captureWorldHandlers) pushBack ["BuildingChanged", _handler];
};
GVAR(captureFrameHandler) = addMissionEventHandler ["EachFrame", {
    call FUNC(captureFrame);
    if (isServer && {diag_tickTime - GVAR(captureLastWorld) >= 10}) then {
        GVAR(captureLastWorld) = diag_tickTime;
        [19, [daytime, overcast, rain, fog, wind select 0, wind select 1]] call FUNC(eventEmit);
    };
}];
true
