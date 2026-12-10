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
GVAR(captureRows) = [];
GVAR(captureRings) = [[[], 0.05], [[], 0.2]];
GVAR(captureWatched) = [];
GVAR(captureProjectiles) = [];
GVAR(captureLastFlush) = diag_tickTime;
GVAR(captureLastWorld) = diag_tickTime;
GVAR(captureStamp) = 0;
GVAR(captureActive) = true;
call GVAR(captureRegisterEvents);
GVAR(captureCreatedHandler) = addMissionEventHandler ["EntityCreated", {params ["_unit"]; [_unit] call FUNC(captureTrack)}];
{[_x] call FUNC(captureTrack)} forEach (allUnits + vehicles);
if (isServer) then {
    [18, [worldName, date select 0, date select 1, date select 2, date select 3, date select 4]] call FUNC(eventEmit);
};
GVAR(captureFrameHandler) = addMissionEventHandler ["EachFrame", {
    call FUNC(captureFrame);
    if (isServer && {diag_tickTime - GVAR(captureLastWorld) >= 10}) then {
        GVAR(captureLastWorld) = diag_tickTime;
        [19, [daytime, overcast, rain, fog, wind select 0, wind select 1]] call FUNC(eventEmit);
    };
}];
true
