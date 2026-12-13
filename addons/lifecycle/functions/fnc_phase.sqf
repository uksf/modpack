#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Starts one phase, records one report per name, and advances when
        every participant has reported or the phase deadline elapses. A late
        report is history. Drain uses its own end rule. The server owns the
        phase clock.

    Parameter(s):
        0: Phase name, or "report", or "advance" <STRING>
        1: Report or advance arguments <ANY>

    Return Value:
        None

    Example:
        ["capture"] call uksf_lifecycle_fnc_phase
*/
params ["_mode", ["_args", []]];

private _order = ["admitStop", "freeze", "capture", "drain", "shutdown"];

private _fnc_deadline = {
    params ["_phase"];
    private _defaults = createHashMapFromArray [
        ["admitStop", 2],
        ["freeze", 2],
        ["capture", 60],
        ["drain", [0, 45] select (GVAR(goal) isEqualTo "shutdown")],
        ["shutdown", 130]
    ];
    private _override = missionNamespace getVariable [QGVAR(deadlines), createHashMap];
    if !(_override isEqualType createHashMap) then {
        _override = createHashMap;
    };
    _override getOrDefault [_phase, _defaults getOrDefault [_phase, 0]]
};

private _fnc_members = {
    private _admitted = missionNamespace getVariable [QEGVAR(persistence,admittedUids), []];
    private _members = [];
    {
        if ((getPlayerUID _x) in _admitted) then {
            _members pushBack [getPlayerUID _x, owner _x, "player"];
        };
    } forEach allPlayers;
    {
        if (_x isKindOf "HeadlessClient_F") then {
            _members pushBack [getPlayerUID _x, owner _x, "hc"];
        };
    } forEach allPlayers;
    _members
};

private _fnc_allReported = {
    params ["_phase"];
    private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
    GVAR(participants) findIf {!(_x in keys _bucket)} < 0
};

if (_mode isEqualTo "report") exitWith {
    _args params ["_name", "_phase", "_result", ["_token", ""]];
    if !(_name in GVAR(participants)) exitWith {};
    if (_phase isNotEqualTo GVAR(phase)) exitWith {
        diag_log text format ["[LC] report late %1 %2 %3", _name, _phase, _result];
    };
    if (!isNil QGVAR(phaseDeadlineAt) && {diag_tickTime >= GVAR(phaseDeadlineAt)} && {_result isEqualTo "done"}) exitWith {
        diag_log text format ["[LC] report late %1 %2 %3", _name, _phase, _result];
    };
    private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
    if (_name in keys _bucket) exitWith {};
    _bucket set [_name, [_result, _token]];
    GVAR(reports) set [_phase, _bucket];
    if (_phase isEqualTo "shutdown" && {_name isEqualTo "persistence"} && {GVAR(goal) isEqualTo "shutdown"}) then {
        GVAR(saveOutcome) = _token;
    };
    diag_log text format ["[LC] report %1 %2 %3 %4", _name, _phase, _result, _token];
    if (_phase isEqualTo "drain") exitWith {
        ["check"] call FUNC(drain);
    };
    if ([_phase] call _fnc_allReported) then {
        ["advance"] call FUNC(phase);
    };
};

if (_mode isEqualTo "advance") exitWith {
    private _phase = GVAR(phase);
    if (_phase isEqualTo "capture") then {
        GVAR(captureClosed) = true;
    };
    if (_phase isEqualTo "shutdown") exitWith {
        ["finish"] call FUNC(command);
    };
    private _index = _order find _phase;
    if (_index < 0 || {_index >= (count _order - 1)}) exitWith {};
    GVAR(phaseToken) = GVAR(phaseToken) + 1;
    [_order select (_index + 1)] call FUNC(phase);
};

if !(_mode in _order) exitWith {};

GVAR(phase) = _mode;
GVAR(phaseToken) = GVAR(phaseToken) + 1;
private _token = GVAR(phaseToken);
private _deadline = [_mode] call _fnc_deadline;
private _hold = 0;
if (_mode isEqualTo "drain" && {GVAR(goal) isEqualTo "shutdown"}) then {
    _hold = 30;
    private _override = missionNamespace getVariable [QGVAR(deadlines), createHashMap];
    if (_override isEqualType createHashMap && {"hold" in keys _override}) then {
        _hold = _override get "hold";
    };
};
if (_mode isEqualTo "freeze") then {
    GVAR(members) = call _fnc_members;
};
GVAR(hold) = _hold;
if (_mode isEqualTo "admitStop") then {
    GVAR(admitting) = false;
    if (GVAR(goal) isEqualTo "shutdown" && {!GVAR(endingSent)}) then {
        ["shutdown_ending"] call EFUNC(api,sendEvent);
        GVAR(endingSent) = true;
        diag_log text "[LC] event shutdown_ending";
    };
};
if (_mode isEqualTo "drain") then {
    ["begin", _hold] call FUNC(drain);
    if (_hold > 0) then {
        [{
            params ["_args", "_idPFH"];
            _args params ["_releaseAt", "_token"];
            if (GVAR(phase) isNotEqualTo "drain" || {GVAR(phaseToken) isNotEqualTo _token}) exitWith {
                [_idPFH] call CBA_fnc_removePerFrameHandler;
            };
            if (diag_tickTime < _releaseAt) exitWith {};
            [_idPFH] call CBA_fnc_removePerFrameHandler;
            diag_log text "[LC] hold release";
            ["hold"] call FUNC(drain);
        }, 0.1, [diag_tickTime + _hold, _token]] call CBA_fnc_addPerFrameHandler;
    };
};
if (_mode isEqualTo "shutdown") then {
    ["enter"] call FUNC(command);
};
GVAR(phaseStartedAt) = diag_tickTime;
GVAR(phaseDeadlineAt) = diag_tickTime + _deadline;
diag_log text format ["[LC] phase %1 %2 %3 %4 %5", _mode, GVAR(runId), GVAR(goal), _deadline, _hold];
[QGVAR(phase), [_mode, GVAR(runId), GVAR(goal), _deadline, _hold, +GVAR(members)]] call CBA_fnc_globalEvent;

[{
    params ["_args", "_idPFH"];
    _args params ["_phase", "_token", "_deadlineAt"];
    if (GVAR(phase) isNotEqualTo _phase || {GVAR(phaseToken) isNotEqualTo _token}) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if (diag_tickTime < _deadlineAt) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    {
        private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
        if !(_x in keys _bucket) then {
            _bucket set [_x, ["failed", "timeout"]];
            GVAR(reports) set [_phase, _bucket];
            if (_phase isEqualTo "shutdown" && {_x isEqualTo "persistence"} && {GVAR(saveOutcome) isEqualTo ""}) then {
                GVAR(saveOutcome) = "timeout";
            };
            if (_x isEqualTo "persistence" && {_phase in ["capture", "shutdown"]} && {GVAR(saveSkipped) isEqualTo false}) then {
                GVAR(saveSkipped) = true;
                diag_log text "[LC] event saveSkipped";
            };
            diag_log text format ["[LC] report %1 %2 failed timeout", _x, _phase];
        };
    } forEach GVAR(participants);
    ["advance"] call FUNC(phase);
}, 0.1, [_mode, _token, GVAR(phaseDeadlineAt)]] call CBA_fnc_addPerFrameHandler;

if (_mode isNotEqualTo "drain" && {GVAR(phase) isEqualTo _mode} && {[_mode] call _fnc_allReported}) then {
    ["advance"] call FUNC(phase);
};
