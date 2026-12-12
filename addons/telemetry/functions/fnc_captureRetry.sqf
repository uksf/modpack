#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Retry one busy or timed-out open until that admission opens, a later admission replaces it, or seal starts. The retry checks that it still owns the admission before the extension call.
    Parameter(s):
        0: Run identifier <STRING>
        1: Producer identifier <NUMBER>
        2: Producer role <STRING>
    Return Value:
        None
    Example:
        ["run", 1, "server"] call uksf_telemetry_fnc_captureRetry
*/
params ["_runId", "_producerId", "_role"];
if (missionNamespace getVariable [QGVAR(sealStarted), false]) exitWith {
    GVAR(openAdmission) = [];
};
GVAR(openAdmission) = [_runId, _producerId, _role];
if (GVAR(openRetryId) >= 0) exitWith {};
GVAR(openRetryId) = [{
    params ["", "_idPFH"];
    private _owned = +GVAR(openAdmission);
    if (missionNamespace getVariable [QGVAR(sealStarted), false] || {_owned isEqualTo []}) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        GVAR(openRetryId) = -1;
        if (GVAR(openAdmission) isEqualTo _owned) then {
            GVAR(openAdmission) = [];
        };
    };
    if (GVAR(openAdmission) isNotEqualTo _owned) exitWith {};
    _owned params ["_runId", "_producerId", "_role"];
    private _result = "uksf" callExtension ["telemetryOpen", [_runId, _producerId, _role]];
    if (_result isEqualType []) then {_result = _result select 0};
    if (missionNamespace getVariable [QGVAR(sealStarted), false] || {GVAR(openAdmission) isNotEqualTo _owned}) exitWith {
        if (missionNamespace getVariable [QGVAR(sealStarted), false]) then {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
            GVAR(openRetryId) = -1;
            GVAR(openAdmission) = [];
        };
    };
    if (_result isEqualTo "error: busy" || {_result isEqualTo "error: timeout"}) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    GVAR(openRetryId) = -1;
    if (GVAR(openAdmission) isEqualTo _owned) then {
        GVAR(openAdmission) = [];
    };
    if (_result isEqualTo "ok") then {
        [_runId, _producerId, _role] call FUNC(captureStart);
    };
}, 0.2, []] call CBA_fnc_addPerFrameHandler;
