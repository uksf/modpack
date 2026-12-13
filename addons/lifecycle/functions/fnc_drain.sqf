#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Kick and drain-end rules. A shutdown kick is one frozen player, via
        #kick of that owner, when every registered name has playerReady for
        the uid or the hold has elapsed. An HC is never kicked. A uid already
        gone is not kicked. Drain ends when every frozen player is gone and
        every registered participant has reported drain, or at the deadline.

    Parameter(s):
        0: Mode, "begin", "ready", "gone", "hold", or "check" <STRING>
        1: Mode arguments <ANY>

    Return Value:
        None

    Example:
        ["begin", 30] call uksf_lifecycle_fnc_drain
*/
params ["_mode", ["_args", []]];

private _fnc_kick = {
    params ["_uid"];
    if (GVAR(goal) isNotEqualTo "shutdown") exitWith {};
    if (_uid in GVAR(gone) || {_uid in GVAR(kicked)}) exitWith {};
    private _member = GVAR(members) select {_x#0 isEqualTo _uid && {_x#2 isEqualTo "player"}};
    if (_member isEqualTo []) exitWith {};
    GVAR(kicked) pushBack _uid;
    private _owner = _member#0#1;
    diag_log text format ["[LC] kick %1 %2", _uid, _owner];
    SERVER_COMMAND serverCommand format ["#kick %1", _owner];
};

private _fnc_readyFor = {
    params ["_uid"];
    private _names = GVAR(ready) getOrDefault [_uid, []];
    GVAR(registered) findIf {!(_x in _names)} < 0 && {GVAR(registered) isNotEqualTo []}
};

if (_mode isEqualTo "begin") exitWith {
    GVAR(hold) = _args;
    if (GVAR(goal) isEqualTo "shutdown" && {_args > 0}) then {
        GVAR(drainGen) = (missionNamespace getVariable [QGVAR(drainGen), 0]) + 1;
        private _gen = GVAR(drainGen);
        private _releaseAt = diag_tickTime + _args;
        [{
            params ["_args", "_idPFH"];
            _args params ["_releaseAt", "_gen"];
            if (GVAR(drainGen) isNotEqualTo _gen || {GVAR(phase) isNotEqualTo "drain"}) exitWith {
                [_idPFH] call CBA_fnc_removePerFrameHandler;
            };
            if (diag_tickTime < _releaseAt) exitWith {};
            [_idPFH] call CBA_fnc_removePerFrameHandler;
            ["hold"] call FUNC(drain);
        }, 0.1, [_releaseAt, _gen]] call CBA_fnc_addPerFrameHandler;
    };
    ["check"] call FUNC(drain);
};

if (_mode isEqualTo "ready") exitWith {
    _args params ["_name", "_uid"];
    if (GVAR(phase) isNotEqualTo "drain") exitWith {};
    if !(_name in GVAR(registered)) exitWith {};
    private _member = GVAR(members) select {_x#0 isEqualTo _uid && {_x#2 isEqualTo "player"}};
    if (_member isEqualTo []) exitWith {};
    private _names = GVAR(ready) getOrDefault [_uid, []];
    if !(_name in _names) then {
        _names pushBack _name;
        GVAR(ready) set [_uid, _names];
    };
    diag_log text format ["[LC] playerReady %1 %2", _name, _uid];
    if ([_uid] call _fnc_readyFor) then {
        [_uid] call _fnc_kick;
    };
};

if (_mode isEqualTo "gone") exitWith {
    private _uid = _args param [0, ""];
    if (_uid isEqualTo "") exitWith {};
    GVAR(gone) pushBackUnique _uid;
    diag_log text format ["[LC] playerGone %1", _uid];
    if (GVAR(phase) isEqualTo "drain") then {
        ["check"] call FUNC(drain);
    };
};

if (_mode isEqualTo "hold") exitWith {
    if (GVAR(phase) isNotEqualTo "drain") exitWith {};
    {
        _x params ["_uid", "", "_role"];
        if (_role isEqualTo "player") then {
            [_uid] call _fnc_kick;
        };
    } forEach GVAR(members);
};

if (GVAR(phase) isNotEqualTo "drain") exitWith {};
private _players = GVAR(members) select {_x#2 isEqualTo "player"};
private _playersGone = _players findIf {!(_x#0 in GVAR(gone))} < 0;
private _bucket = GVAR(reports) getOrDefault ["drain", createHashMap];
private _reported = GVAR(registered) findIf {!(_x in keys _bucket)} < 0;
if (_playersGone && {_reported}) then {
    ["advance"] call FUNC(phase);
};
