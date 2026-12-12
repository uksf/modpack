#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Retry one busy or timed-out open until that admission opens or its deadline passes.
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
GVAR(openAdmission) = [_runId, _producerId, _role, diag_tickTime + 30];
if (GVAR(openRetryId) >= 0) exitWith {};
GVAR(openRetryId) = [{
    params ["", "_idPFH"];
    if (GVAR(openAdmission) isEqualTo []) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        GVAR(openRetryId) = -1;
    };
    GVAR(openAdmission) params ["_runId", "_producerId", "_role", "_deadline"];
    if (diag_tickTime >= _deadline) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        GVAR(openRetryId) = -1;
        GVAR(openAdmission) = [];
        diag_log text format ["[UKSF telemetry] open gave up run %1 producer %2", _runId, _producerId];
    };
    private _result = "uksf" callExtension ["telemetryOpen", [_runId, _producerId, _role]];
    if (_result isEqualType []) then {_result = _result select 0};
    if (_result isEqualTo "error: busy" || {_result isEqualTo "error: timeout"}) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    GVAR(openRetryId) = -1;
    GVAR(openAdmission) = [];
    if (_result isEqualTo "ok") then {
        [_runId, _producerId, _role] call FUNC(captureStart);
    };
}, 0.2, []] call CBA_fnc_addPerFrameHandler;
