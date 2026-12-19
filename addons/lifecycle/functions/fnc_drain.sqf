#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        The one drain record. Freeze indexes the frozen producers by owner and
        the frozen player connections by identity. A producer whose open is
        confirmed after freeze joins once, while the terminal command has not
        started and either the phase is freeze, capture or drain, or the phase
        is shutdown after a drain that does not require upload, so a later
        shutdown drain waits on it. Join is accepted before freeze, where
        freeze takes the producer from the capture membership, and refused
        otherwise. Begin starts the drain
        with whether upload is required and the release threshold, and waits
        again on every producer without a departed result, so a shutdown drain
        after a restart drain asks again for upload results. A seal result
        records one terminal result per frozen producer with its final seal
        and removes it from its owner's waiting producers; a departure counts
        from freeze, any other result only during drain. A confirmed seal that
        arrives after the drain has stopped waiting is reported on this run and
        does not move the deadline or reopen the drain. A second result, or a
        result for another run, is history. A gone connection is dropped only when it is a
        frozen identity. The tick releases a frozen player connection by #kick
        when its owner has no waiting producer or the release threshold has
        elapsed, and only while that connection is still current. An HC is
        never kicked. Drain is settled when upload is not required, or every
        frozen producer has a result and every frozen player connection is
        gone. Expire marks the remaining producers timed out. A newly recorded
        seal word or timeout is reported to the API.

    Parameter(s):
        0: Mode, "freeze", "join", "begin", "result", "gone", "tick" or
           "expire" <STRING>
        1: Join [owner, producer id], begin [upload required, release
           seconds], result [producer id,
           "done", "sealed", "failed" or "departed", final seal], gone
           [[owner, join id]] <ARRAY>

    Return Value:
        Join: true when the producer is or will be in the drain <BOOL>
        Tick: true when drain is settled <BOOL>
        Otherwise: None

    Example:
        ["result", [9, "done", ["run", "9", 3, "sha"]]] call uksf_lifecycle_fnc_drain
*/
params ["_mode", ["_args", []]];

if (_mode isEqualTo "freeze") exitWith {
    GVAR(producerOwners) = createHashMap;
    GVAR(waiting) = createHashMap;
    {
        _x params ["_owner", "_producerId"];
        GVAR(producerOwners) set [_producerId, _owner];
    } forEach GVAR(producers);
    GVAR(present) = createHashMap;
    {
        _x params ["_uid", "_owner", "_join"];
        GVAR(present) set [[_owner, _join], _uid];
    } forEach GVAR(members);
    GVAR(unreleased) = +GVAR(present);
};

if (_mode isEqualTo "join") exitWith {
    _args params ["_owner", "_producerId"];
    private _beforeFreeze = GVAR(phase) in ["", "admitStop"];
    private _joins = !_beforeFreeze && {!GVAR(commandStarted)} && {
        GVAR(phase) in ["freeze", "capture", "drain"]
        || {GVAR(phase) isEqualTo "shutdown" && {!isNil QGVAR(drain)} && {!(GVAR(drain) get "upload")}}
    };
    if (_joins && {!(_producerId in GVAR(producerOwners))}) then {
        GVAR(producers) pushBack [_owner, _producerId];
        GVAR(producerOwners) set [_producerId, _owner];
        if (!isNil QGVAR(drain)) then {
            (GVAR(waiting) getOrDefaultCall [_owner, {[]}, true]) pushBack _producerId;
        };
        INFO_2("producer joined %1 %2",_owner,_producerId);
    };
    _beforeFreeze || _joins
};

if (_mode isEqualTo "begin") exitWith {
    _args params ["_upload", "_hold"];
    {
        if ((GVAR(results) get _x) isNotEqualTo "departed") then {
            GVAR(results) deleteAt _x;
        };
    } forEach keys GVAR(results);
    GVAR(waiting) = createHashMap;
    {
        if !(_x in GVAR(results)) then {
            (GVAR(waiting) getOrDefaultCall [_y, {[]}, true]) pushBack _x;
        };
    } forEach GVAR(producerOwners);
    GVAR(drain) = createHashMapFromArray [
        ["upload", _upload],
        ["releaseAt", diag_tickTime + _hold]
    ];
};

if (_mode isEqualTo "gone") exitWith {
    _args params ["_identity"];
    if !(_identity in GVAR(present)) exitWith {};
    GVAR(present) deleteAt _identity;
    GVAR(unreleased) deleteAt _identity;
    INFO_1("playerGone %1",_identity);
};

if (_mode isEqualTo "result") exitWith {
    _args params ["_producerId", "_result", ["_final", []]];
    private _departed = _result isEqualTo "departed";
    private _late = !_departed && {GVAR(phase) isNotEqualTo "drain" || {diag_tickTime >= GVAR(phaseDeadlineAt)}};
    if (_late) then {
        WARNING_3("seal late %1 %2 %3",_producerId,_result,_final);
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
    if (GVAR(phase) isEqualTo "drain" && {count GVAR(results) isEqualTo count GVAR(producerOwners)}) then {
        private _failed = (values GVAR(results)) findIf {!(_x in ["done", "departed"])} >= 0;
        ["report", ["telemetry", "drain", ["done", "failed"] select _failed]] call FUNC(phase);
    };
};

if (isNil QGVAR(drain)) exitWith {false};

if (_mode isEqualTo "expire") exitWith {
    {
        if !(_x in GVAR(results)) then {
            GVAR(results) set [_x, "timeout"];
            ["producer", [["id", _x], ["seal", "timeout"]]] call FUNC(report);
            WARNING_1("seal %1 timeout",_x);
        };
    } forEach GVAR(producerOwners);
    GVAR(waiting) = createHashMap;
};

if !(GVAR(drain) get "upload") exitWith {true};

private _release = diag_tickTime >= (GVAR(drain) get "releaseAt");
private _released = [];
{
    if (_release || {!((_x#0) in GVAR(waiting))}) then {
        _released pushBack [_x, _y];
    };
} forEach GVAR(unreleased);
{
    _x params ["_identity", "_uid"];
    _identity params ["_owner"];
    GVAR(unreleased) deleteAt _identity;
    if (([_owner] call FUNC(connection)) isEqualTo _identity) then {
        INFO_2("kick %1 %2",_uid,_owner);
        SERVER_COMMAND serverCommand format ["#kick %1", _owner];
    } else {
        GVAR(present) deleteAt _identity;
    };
} forEach _released;

count GVAR(results) isEqualTo count GVAR(producerOwners) && {count GVAR(present) isEqualTo 0}
