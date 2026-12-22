#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one terminal seal result per frozen producer and removes it
        from its owner's waiting producers. A departure counts from freeze,
        any other result only during drain. A confirmed seal that arrives
        after the drain has stopped waiting is reported on this run and does
        not move the deadline or reopen the drain. A second result, or a
        result for another run, is history. A newly recorded seal word is
        reported. Every departure is reported, before or after freeze.

    Parameter(s):
        0: Producer id <NUMBER>
        1: Result, done, sealed, failed or departed <STRING>
        2: Final seal, [run, producer, segment, sha256] <ARRAY> (Optional)

    Return Value:
        None

    Example:
        [9, "done", ["run", "9", 3, "sha"]] call uksf_lifecycle_fnc_producerResult
*/
params ["_producerId", "_result", ["_final", []]];

private _departed = _result isEqualTo "departed";
private _late = !_departed && {GVAR(phase) isNotEqualTo "drain" || {diag_tickTime >= GVAR(phaseDeadlineAt)}};
if (_late) then {
    WARNING_3("seal late %1 %2 %3",_producerId,_result,_final);
};
if (_departed) then {
    ["producer", [["id", _producerId], ["departed", true]]] call FUNC(report);
};
if (!(_producerId in GVAR(producerOwners))) exitWith {};
private _known = GVAR(results) getOrDefault [_producerId, ""];
if (_producerId in GVAR(results) && {_known in ["done", "sealed", "failed", "departed"]}) exitWith {};
private _run = _final param [0, ""];
if (_run isNotEqualTo "" && {_run isNotEqualTo GVAR(runId)}) exitWith {};
if (_late) exitWith {
    if (_result in ["done", "sealed", "failed"]) then {
        GVAR(results) set [_producerId, _result];
        ["producer", [["id", _producerId], ["seal", _result]]] call FUNC(report);
    };
};
GVAR(results) set [_producerId, _result];
private _owner = GVAR(producerOwners) get _producerId;
private _ownerWaiting = GVAR(waiting) getOrDefault [_owner, []];
if (_producerId in _ownerWaiting) then {
    _ownerWaiting deleteAt (_ownerWaiting find _producerId);
};
if (_ownerWaiting isEqualTo []) then {
    GVAR(waiting) deleteAt _owner;
};
INFO_3("seal %1 %2 %3",_producerId,_result,_final);
if (_result in ["done", "sealed", "failed"]) then {
    ["producer", [["id", _producerId], ["seal", _result]]] call FUNC(report);
};
