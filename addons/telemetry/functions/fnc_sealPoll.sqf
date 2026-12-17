#include "..\script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Per-frame poll of one seal. Waits until the writer is sealed or in
        error, or the seal deadline passes. When uksf_telemetry_sealUpload is
        set the word is done only for a committed or duplicate receipt equal
        to final, polled until uksf_telemetry_sealFlushUntil; a spool that was
        already sealed before is sealed instead of waiting. Stores the result
        in uksf_telemetry_sealResult and sends it to the lifecycle drain.

    Parameter(s):
        0: Arguments [producer id, run id, seal deadline tick, seal begin
           tick, sealed before] <ARRAY>
        1: Per-frame handler id <NUMBER>

    Return Value:
        None

    Example:
        [uksf_telemetry_fnc_sealPoll, 0.1, uksf_telemetry_sealArgs] call CBA_fnc_addPerFrameHandler
*/
params ["_args", "_idPFH"];
_args params ["_producerId", "_runId", "_sealBy", "_sealBegun", "_sealedBefore"];

private _raw = ("uksf" callExtension ["telemetryStatus", []])#0;
private _status = if ((_raw select [0, 1]) == "[") then {parseSimpleArray _raw} else {[]};
private _state = _status param [0, "error"];
private _warning = _status param [11, ""];
private _final = _status param [12, []];
if (_warning isNotEqualTo "") then {
    [_warning] call FUNC(captureLimit);
};
if (_state isNotEqualTo "sealed" && {_state isNotEqualTo "error"} && {diag_tickTime < _sealBy}) exitWith {};

private _word = ["failed", "done"] select (_state isEqualTo "sealed");
if (GVAR(sealUpload) && {_state isEqualTo "sealed"}) then {
    private _flushUntil = GVAR(sealFlushUntil);
    private _remaining = (0 max ((_flushUntil - diag_tickTime) * 1000)) toFixed 0;
    private _rawReceipt = ("uksf" callExtension ["telemetryFlush", [_remaining]])#0;
    private _receipt = if ((_rawReceipt select [0, 1]) == "[") then {parseSimpleArray _rawReceipt} else {[]};
    _receipt params [["_receiptStatus", ""], ["_sha", ""], ["_run", ""], ["_producer", -1], ["_segNo", -1]];
    _word = ["failed", "done"] select (
        _receiptStatus in ["committed", "duplicate"]
        && {_final isNotEqualTo []}
        && {(_final select 0) isEqualTo _runId}
        && {[_run, _producer, _segNo, _sha] isEqualTo _final}
    );
    if (_word isEqualTo "failed") then {
        _word = ["", "sealed"] select _sealedBefore;
        if (_word isEqualTo "" && {diag_tickTime >= _flushUntil}) then {
            _word = "failed";
        };
    };
};
if (_word isEqualTo "") exitWith {};

[_idPFH] call CBA_fnc_removePerFrameHandler;
private _line = format ["seal done producer %1 status %2 %3 ms %4 final %5", _producerId, _state, _word, round ((diag_tickTime - _sealBegun) * 1000), _final];
if (_word isEqualTo "failed") then {
    ERROR(_line);
} else {
    INFO(_line);
};
GVAR(sealResult) = [_producerId, _word, _final];
[QEGVAR(lifecycle,sealed), GVAR(sealResult)] call CBA_fnc_serverEvent;
