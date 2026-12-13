#include "..\script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Stops capture, seals the local spool and reports its outcome. Every role flushes until the drain deadline and reports the parsed native receipt. A terminal writer error is reported at once and is never replaced by the initial reply.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_seal
*/

if (GVAR(sealStarted)) exitWith {};
GVAR(sealStarted) = true;

call FUNC(captureStop);
GVAR(openAdmission) = [];
private _producerId = missionNamespace getVariable [QGVAR(producerId), -1];
private _role = missionNamespace getVariable [QGVAR(role), ""];
private _sealBegun = diag_tickTime;
diag_log format ["[UKSF telemetry] seal begin producer %1 tick %2", _producerId, _sealBegun];
"uksf" callExtension ["telemetrySeal", []];

[{
    params ["_args", "_idPFH"];
    _args params ["_producerId", "_role", "_deadline", "_flushDeadline", "_sealBegun"];

    private _raw = ("uksf" callExtension ["telemetryStatus", []])#0;
    private _status = if ((_raw select [0, 1]) == "[") then {parseSimpleArray _raw} else {[]};
    private _sealStatus = _status param [0, "error"];
    private _dropped = _status param [5, 0];
    private _warning = _status param [11, ""];
    if (_warning isNotEqualTo "") then {
        [_warning] call FUNC(captureLimit);
    };
    private _rawFlush = "";
    private _hold = missionNamespace getVariable [QGVAR(phaseHold), 0];
    private _flushUntil = missionNamespace getVariable [QGVAR(flushUntil), 0];
    private _flushing = _flushUntil > 0 || {_hold > 0};
    if (_sealStatus isEqualTo "sealed" && {_flushing}) then {
        if (_flushDeadline == 0) then {
            _flushDeadline = if (_flushUntil > 0) then {_flushUntil} else {diag_tickTime + _hold};
            _args set [3, _flushDeadline];
        };
        private _remaining = (0 max ((_flushDeadline - diag_tickTime) * 1000)) toFixed 0;
        _rawFlush = ("uksf" callExtension ["telemetryFlush", [_remaining]])#0;
    };
    private _flushState = [_rawFlush] call FUNC(receipt);

    if (_sealStatus isNotEqualTo "sealed" && {_sealStatus isNotEqualTo "error"} && {diag_tickTime < _deadline}) exitWith {};
    if (_sealStatus isNotEqualTo "sealed" && {_sealStatus isNotEqualTo "error"}) then {
        _sealStatus = "timeout";
    };
    if (_flushing && {_sealStatus isEqualTo "sealed"} && {_rawFlush isEqualTo ""} && {diag_tickTime < _flushDeadline}) exitWith {};

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    diag_log format ["[UKSF telemetry] seal done producer %1 status %2 ms %3", _producerId, _sealStatus, round ((diag_tickTime - _sealBegun) * 1000)];
    [QGVAR(sealResult), [_producerId, _sealStatus, _flushState, _dropped, _status param [3, ""], _status param [1, 0]]] call CBA_fnc_serverEvent;
}, 0.1, [_producerId, _role, diag_tickTime + 10, 0, _sealBegun]] call CBA_fnc_addPerFrameHandler;
