#include "..\script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Stops capture, seals the local spool once and sends one status word
        for this producer to the lifecycle drain. When upload is required the
        word is done only for a committed or duplicate receipt equal to the
        final sealed segment [run, producer, segment, sha256] of this run,
        polled until the deadline; otherwise it is done once sealed. A
        writer error, a seal that does not finish, or no matching receipt
        by the deadline is failed.

    Parameter(s):
        0: Run id <STRING>
        1: Upload required <BOOL>
        2: Deadline seconds <NUMBER>

    Return Value:
        None

    Example:
        ["run", true, 45] call uksf_telemetry_fnc_seal
*/
params [["_runId", "", [""]], ["_upload", false, [false]], ["_deadline", 0, [0]]];

if (GVAR(sealStarted)) exitWith {};
GVAR(sealStarted) = true;

call FUNC(captureStop);
GVAR(openAdmission) = [];
private _producerId = missionNamespace getVariable [QGVAR(producerId), -1];
private _sealBegun = diag_tickTime;
diag_log format ["[UKSF telemetry] seal begin producer %1 tick %2", _producerId, _sealBegun];
"uksf" callExtension ["telemetrySeal", []];

[{
    params ["_args", "_idPFH"];
    _args params ["_producerId", "_runId", "_upload", "_sealBy", "_flushUntil", "_sealBegun"];

    private _raw = ("uksf" callExtension ["telemetryStatus", []])#0;
    private _status = if ((_raw select [0, 1]) == "[") then {parseSimpleArray _raw} else {[]};
    private _state = _status param [0, "error"];
    private _warning = _status param [11, ""];
    if (_warning isNotEqualTo "") then {
        [_warning] call FUNC(captureLimit);
    };
    if (_state isNotEqualTo "sealed" && {_state isNotEqualTo "error"} && {diag_tickTime < _sealBy}) exitWith {};

    private _word = ["failed", "done"] select (_state isEqualTo "sealed");
    if (_upload && {_state isEqualTo "sealed"}) then {
        private _remaining = (0 max ((_flushUntil - diag_tickTime) * 1000)) toFixed 0;
        private _rawReceipt = ("uksf" callExtension ["telemetryFlush", [_remaining]])#0;
        private _receipt = if ((_rawReceipt select [0, 1]) == "[") then {parseSimpleArray _rawReceipt} else {[]};
        _receipt params [["_receiptStatus", ""], ["_sha", ""], ["_run", ""], ["_producer", -1], ["_segNo", -1]];
        private _final = _status param [12, []];
        _word = ["failed", "done"] select (
            _receiptStatus in ["committed", "duplicate"]
            && {_final isNotEqualTo []}
            && {(_final select 0) isEqualTo _runId}
            && {[_run, _producer, _segNo, _sha] isEqualTo _final}
        );
        if (_word isEqualTo "failed" && {diag_tickTime < _flushUntil}) then {
            _word = "";
        };
    };
    if (_word isEqualTo "") exitWith {};

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    diag_log format ["[UKSF telemetry] seal done producer %1 status %2 %3 ms %4", _producerId, _state, _word, round ((diag_tickTime - _sealBegun) * 1000)];
    [QEGVAR(lifecycle,sealed), [_producerId, _word]] call CBA_fnc_serverEvent;
}, 0.1, [_producerId, _runId, _upload, diag_tickTime + ([10, 10 min _deadline] select _upload), diag_tickTime + _deadline, _sealBegun]] call CBA_fnc_addPerFrameHandler;
