#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        The one drain record. Begin starts it with whether upload is required
        and the release threshold, and records departed for every producer
        that left before it. A seal result records one terminal result per
        frozen producer with its final seal; a second or late result is
        history, and a departure before the drain waits for begin. A gone
        connection is recorded by identity. The tick releases a frozen player
        connection by #kick when every producer on its owner has a result or
        the release threshold has elapsed, and only while that connection is
        still current. An HC is never kicked. Drain is settled when upload is
        not required, or every frozen producer has a result and every frozen
        player connection is gone. Expire marks the remaining producers timed
        out.

    Parameter(s):
        0: Mode, "begin", "result", "gone", "tick" or "expire" <STRING>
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

if (_mode isEqualTo "begin") exitWith {
    _args params ["_upload", "_hold"];
    GVAR(drain) = createHashMapFromArray [
        ["upload", _upload],
        ["releaseAt", diag_tickTime + _hold],
        ["results", createHashMap],
        ["kicked", []]
    ];
    {
        _x params ["_producerId", "_result", "_final"];
        (GVAR(drain) get "results") set [_producerId, _result];
        diag_log text format ["[LC] seal %1 %2 %3", _producerId, _result, _final];
    } forEach EGVAR(telemetry,departed);
};

if (_mode isEqualTo "gone") exitWith {
    _args params ["_identity"];
    GVAR(gone) pushBackUnique _identity;
    diag_log text format ["[LC] playerGone %1", _identity];
};

if (isNil QGVAR(drain)) exitWith {false};
private _results = GVAR(drain) get "results";
private _fnc_settled = {GVAR(producers) findIf {!((_x#1) in _results)} < 0};

if (_mode isEqualTo "result") exitWith {
    _args params ["_producerId", "_result", ["_final", []]];
    if (GVAR(phase) isNotEqualTo "drain" || {diag_tickTime >= GVAR(phaseDeadlineAt)}) exitWith {
        if (_result isNotEqualTo "departed") then {
            diag_log text format ["[LC] seal late %1 %2 %3", _producerId, _result, _final];
        };
    };
    if (GVAR(producers) findIf {(_x#1) isEqualTo _producerId} < 0 || {_producerId in _results}) exitWith {};
    _results set [_producerId, _result];
    diag_log text format ["[LC] seal %1 %2 %3", _producerId, _result, _final];
    if (call _fnc_settled) then {
        private _failed = false;
        {
            if !(_y in ["done", "departed"]) then {
                _failed = true;
            };
        } forEach _results;
        ["report", ["telemetry", "drain", ["done", "failed"] select _failed]] call FUNC(phase);
    };
};

if (_mode isEqualTo "expire") exitWith {
    {
        _x params ["", "_producerId"];
        if !(_producerId in _results) then {
            _results set [_producerId, "timeout"];
            diag_log text format ["[LC] seal %1 timeout", _producerId];
        };
    } forEach GVAR(producers);
};

if !(GVAR(drain) get "upload") exitWith {true};

private _kicked = GVAR(drain) get "kicked";
private _release = diag_tickTime >= (GVAR(drain) get "releaseAt");
{
    _x params ["_uid", "_owner", "_join"];
    private _identity = [_owner, _join];
    if (!(_identity in GVAR(gone)) && {!(_identity in _kicked)}) then {
        private _waiting = GVAR(producers) findIf {(_x#0) isEqualTo _owner && {!((_x#1) in _results)}} >= 0;
        if (_release || {!_waiting}) then {
            _kicked pushBack _identity;
            if (([_owner] call FUNC(connection)) isEqualTo _identity) then {
                diag_log text format ["[LC] kick %1 %2", _uid, _owner];
                SERVER_COMMAND serverCommand format ["#kick %1", _owner];
            } else {
                GVAR(gone) pushBackUnique _identity;
            };
        };
    };
} forEach GVAR(members);

(call _fnc_settled) && {GVAR(members) findIf {!([_x#1, _x#2] in GVAR(gone))} < 0}
