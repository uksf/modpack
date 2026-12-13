#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Waits until an event the extension queued is no longer pending, or
        the budget elapses, then calls the callback. A budget of zero does
        not start a wait. Lifecycle uses this for the mission_ended and
        shutdown_stopping budgets. It does not decide whether a save was stored.

    Parameter(s):
        0: Delivery sequence number <NUMBER>
        1: Budget in seconds <NUMBER>
        2: Callback <CODE>
        3: Callback arguments <ANY>
        4: Absolute deadline. A result at or after it is a timeout <NUMBER> (default: none)

    Return Value:
        None

    Example:
        [_seq, 10, {params ["_outcome", "_args"]}, []] call uksf_api_fnc_whenSent
*/
params ["_seq", "_timeout", "_callback", ["_callbackArgs", []], ["_deadlineAt", -1]];

if (_seq <= 0) exitWith {
    ["unsent", _callbackArgs] call _callback;
};

private _end = diag_tickTime + _timeout;
if (_deadlineAt >= 0) then {
    _end = _end min _deadlineAt;
};
if (_timeout <= 0 || {diag_tickTime >= _end}) exitWith {
    ["timeout", _callbackArgs] call _callback;
};

[{
    params ["_args", "_idPFH"];
    _args params ["_seq", "_deadline", "_callback", "_callbackArgs", "_nextPoll"];

    private _now = diag_tickTime;
    if (_now >= _deadline) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        ["timeout", _callbackArgs] call _callback;
    };
    if (_now < _nextPoll) exitWith {};

    private _outcome = ("uksf" callExtension ["delivered", [_seq toFixed 0]])#0;
    _now = diag_tickTime;
    if (_now >= _deadline) then {
        _outcome = "timeout";
    };
    if (_outcome isEqualTo "pending") exitWith {
        _args set [4, (_now + 0.5) min _deadline];
    };

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    [_outcome, _callbackArgs] call _callback;
}, 0, [_seq, _end, _callback, _callbackArgs, (diag_tickTime + 0.5) min _end]] call CBA_fnc_addPerFrameHandler;
