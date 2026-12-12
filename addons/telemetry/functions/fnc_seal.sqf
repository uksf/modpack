#include "..\script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Stops capture, seals the local spool and reports its outcome.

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
private _producerId = missionNamespace getVariable [QGVAR(producerId), -1];
private _role = missionNamespace getVariable [QGVAR(role), ""];
private _sealBegun = diag_tickTime;
diag_log format ["[UKSF telemetry] seal begin producer %1 tick %2", _producerId, _sealBegun];
private _sealReply = ("uksf" callExtension ["telemetrySeal", []])#0;

[{
    params ["_args", "_idPFH"];
    _args params ["_producerId", "_role", "_deadline", "_flushDeadline", "_sealReply", "_sealBegun"];

    private _raw = ("uksf" callExtension ["telemetryStatus", []])#0;
    private _status = if ((_raw select [0, 1]) == "[") then {parseSimpleArray _raw} else {[]};
    private _sealStatus = _status param [0, "error"];
    private _dropped = _status param [5, 0];
    private _flushState = "notRequested";

    if (_sealStatus == "sealed" && {_role == "client"}) then {
        if (_flushDeadline == 0) then {
            _flushDeadline = diag_tickTime + 30;
            _args set [3, _flushDeadline];
        };
        private _remaining = (0 max ((_flushDeadline - diag_tickTime) * 1000)) toFixed 0;
        _flushState = ("uksf" callExtension ["telemetryFlush", [_remaining]])#0;
        if (_flushState isEqualTo "" && {diag_tickTime >= _flushDeadline}) then {
            _flushState = "timeout";
        };
    };

    if (_sealStatus != "sealed" && {diag_tickTime < _deadline}) exitWith {};
    if (_sealStatus != "sealed") then {
        _sealStatus = if ((_sealReply select [0, 5]) == "error") then {_sealReply} else {"timeout"};
    };
    call FUNC(captureLimit);
    if (_role == "client" && {_sealStatus == "sealed"} && {_flushState isEqualTo ""} && {diag_tickTime < _flushDeadline}) exitWith {};

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    diag_log format ["[UKSF telemetry] seal done producer %1 status %2 ms %3", _producerId, _sealStatus, round ((diag_tickTime - _sealBegun) * 1000)];
    [QGVAR(sealResult), [_producerId, _sealStatus, _flushState, _dropped]] call CBA_fnc_serverEvent;
}, 0.1, [_producerId, _role, diag_tickTime + 10, 0, _sealReply, _sealBegun]] call CBA_fnc_addPerFrameHandler;
