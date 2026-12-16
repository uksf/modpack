#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        The one drain record. Freeze indexes the frozen producers by owner and
        the frozen player connections by identity. Begin starts the drain with
        whether upload is required and the release threshold. A seal result
        records one terminal result per frozen producer with its final seal
        and removes it from its owner's waiting producers; a departure counts
        from freeze, any other result only during drain, and a second or late
        result is history. A gone connection is dropped only when it is a
        frozen identity. The tick releases a frozen player connection by #kick
        when its owner has no waiting producer or the release threshold has
        elapsed, and only while that connection is still current. An HC is
        never kicked. Drain is settled when upload is not required, or every
        frozen producer has a result and every frozen player connection is
        gone. Expire marks the remaining producers timed out.

    Parameter(s):
        0: Mode, "freeze", "begin", "result", "gone", "tick" or "expire"
           <STRING>
        1: Begin [upload required, release seconds], result [producer id,
           "done", "sealed", "failed" or "departed", final seal], gone
           [[owner, join id]] <ARRAY>

    Return Value:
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
        (GVAR(waiting) getOrDefaultCall [_owner, {[]}, true]) pushBack _producerId;
    } forEach GVAR(producers);
    GVAR(present) = createHashMap;
    {
        _x params ["_uid", "_owner", "_join"];
        GVAR(present) set [[_owner, _join], _uid];
    } forEach GVAR(members);
    GVAR(unreleased) = +GVAR(present);
};

if (_mode isEqualTo "begin") exitWith {
    _args params ["_upload", "_hold"];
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
    if (!_departed && {GVAR(phase) isNotEqualTo "drain" || {diag_tickTime >= GVAR(phaseDeadlineAt)}}) exitWith {
        WARNING_3("seal late %1 %2 %3",_producerId,_result,_final);
    };
    if (!(_producerId in GVAR(producerOwners)) || {_producerId in GVAR(results)}) exitWith {};
    GVAR(results) set [_producerId, _result];
    private _owner = GVAR(producerOwners) get _producerId;
    private _ownerWaiting = GVAR(waiting) get _owner;
    _ownerWaiting deleteAt (_ownerWaiting find _producerId);
    if (_ownerWaiting isEqualTo []) then {
        GVAR(waiting) deleteAt _owner;
    };
    INFO_3("seal %1 %2 %3",_producerId,_result,_final);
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
