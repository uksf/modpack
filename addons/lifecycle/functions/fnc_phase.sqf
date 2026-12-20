#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Phase coordinator. Entering a phase announces it to every machine
        once, with the run, the goal, the deadline, the release threshold and
        the frozen members. A report only records one result per name. One
        tick per frame, after dispatch has returned, advances the phase when
        every participant has reported, or drain is settled, or the phase
        deadline has elapsed. A persistence capture that is still working
        holds the capture phase open past its deadline until it reports.
        A shutdown accepted after a restart drain began runs the shutdown
        drain again after the shutdown phase, reusing that capture, seal and
        save, and the terminal command follows that drain.
        After expiry a late report of any result is history. The server owns
        the phase clock. Entering a phase reports the phase and the goal at
        entry to the API.

    Parameter(s):
        0: Phase name, "report" or "tick" <STRING>
        1: Report arguments [name, phase, result, token], or tick arguments
           [phase, token] <ARRAY>

    Return Value:
        Tick: true when the tick for that phase is finished <BOOL>
        Otherwise: None

    Example:
        ["capture"] call uksf_lifecycle_fnc_phase
*/
params ["_mode", ["_args", []]];

private _order = ["admitStop", "freeze", "capture", "drain", "shutdown"];

if (_mode isEqualTo "report") exitWith {
    _args params ["_name", "_phase", "_result", ["_token", ""]];
    if !(_name in GVAR(participants)) exitWith {};
    private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
    if (_phase isNotEqualTo GVAR(phase) || {_name in _bucket}) exitWith {
        WARNING_3("report late %1 %2 %3",_name,_phase,_result);
    };
    _bucket set [_name, [_result, _token]];
    GVAR(reports) set [_phase, _bucket];
    INFO_4("report %1 %2 %3 %4",_name,_phase,_result,_token);
};

if (_mode isEqualTo "tick") exitWith {
    _args params ["_phase", "_token"];
    if (GVAR(phase) isNotEqualTo _phase || {GVAR(phaseToken) isNotEqualTo _token}) exitWith {true};
    private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
    private _complete = if (_phase isEqualTo "drain") then {
        ["tick"] call FUNC(drain)
    } else {
        GVAR(participants) findIf {!(_x in _bucket)} < 0
    };
    if (!_complete && {diag_tickTime < GVAR(phaseDeadlineAt) || {_phase isEqualTo "capture" && {missionNamespace getVariable [QEGVAR(persistence,capturing), false]}}}) exitWith {false};
    if (!_complete) then {
        if (_phase isEqualTo "drain") then {
            ["expire"] call FUNC(drain);
        };
        {
            if !(_x in _bucket) then {
                _bucket set [_x, ["failed", "timeout"]];
                if (_x isEqualTo "persistence" && {_phase in ["capture", "shutdown"]} && {!GVAR(saveSkipped)}) then {
                    GVAR(saveSkipped) = true;
                    WARNING("event saveSkipped");
                };
                WARNING_2("report %1 %2 failed timeout",_x,_phase);
            };
        } forEach GVAR(participants);
        GVAR(reports) set [_phase, _bucket];
    };
    if (_phase isEqualTo "capture") then {
        GVAR(captureClosed) = true;
    };
    if (_phase isEqualTo "shutdown" && {GVAR(goal) isEqualTo "shutdown"} && {!(GVAR(drain) get "upload")}) exitWith {
        ["drain"] call FUNC(phase);
        true
    };
    if ("shutdown" in GVAR(reports)) exitWith {
        ["finish"] call FUNC(command);
        true
    };
    [_order select ((_order find _phase) + 1)] call FUNC(phase);
    true
};

if !(_mode in _order) exitWith {};

private _defaults = createHashMapFromArray [
    ["admitStop", 2],
    ["freeze", 2],
    ["capture", 60],
    ["drain", [0, 45] select (GVAR(goal) isEqualTo "shutdown")],
    ["shutdown", 130],
    ["hold", [0, 30] select (GVAR(goal) isEqualTo "shutdown")]
];
private _deadline = _defaults get _mode;
private _hold = 0;

GVAR(phase) = _mode;
["phase", [["goal", GVAR(goal)], ["phase", _mode]]] call FUNC(report);
GVAR(phaseToken) = GVAR(phaseToken) + 1;
GVAR(reports) deleteAt _mode;
GVAR(phaseDeadlineAt) = diag_tickTime + _deadline;

if (_mode isEqualTo "admitStop" && {GVAR(goal) isEqualTo "shutdown"} && {!GVAR(endingSent)}) then {
    ["shutdown_ending"] call EFUNC(api,sendEvent);
    GVAR(endingSent) = true;
    INFO("event shutdown_ending");
};
if (_mode isEqualTo "freeze") then {
    GVAR(members) = [];
    {
        _y params ["_identity", "_admitted"];
        if (_admitted && {([_identity#0] call FUNC(connection)) isEqualTo _identity}) then {
            GVAR(members) pushBack [_x, _identity#0, _identity#1];
        };
    } forEach GVAR(admissions);
    GVAR(producers) = call EFUNC(telemetry,captureMembers);
    ["freeze"] call FUNC(drain);
    INFO_2("freeze members %1 producers %2",GVAR(members),GVAR(producers));
};
if (_mode isEqualTo "drain") then {
    _hold = _defaults get "hold";
    ["begin", [GVAR(goal) isEqualTo "shutdown", _hold]] call FUNC(drain);
};
if (_mode isEqualTo "shutdown") then {
    ["enter"] call FUNC(command);
};

INFO_5("phase %1 %2 %3 %4 %5",_mode,GVAR(runId),GVAR(goal),_deadline,_hold);
[QGVAR(phase), [_mode, GVAR(runId), GVAR(goal), _deadline, _hold, +GVAR(members)]] call CBA_fnc_globalEvent;

[{
    params ["_args", "_idPFH"];
    if (["tick", _args] call FUNC(phase)) then {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
}, 0, [_mode, GVAR(phaseToken)]] call CBA_fnc_addPerFrameHandler;
