#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Polls the extension every 0.5 s for the delivery outcome of an
        acknowledged event without blocking the game thread, then calls
        the callback with [outcome, callback arguments]

    Parameter(s):
        0: Delivery sequence number <NUMBER>
        1: Poll timeout in seconds <NUMBER>
        2: Callback <CODE>
        3: Callback arguments <ANY>
        4: Absolute deadline. A result at or after it is a timeout <NUMBER> (default: none)

    Return Value:
        None

    Example:
        [_seq, 130, {params ["_outcome", "_args"]}, []] call uksf_persistence_fnc_waitForDelivery
*/
params ["_seq", "_timeout", "_callback", ["_callbackArgs", []], ["_deadlineAt", -1]];

if (_seq <= 0) exitWith {
    ["unsent", _callbackArgs] call _callback;
};

private _end = diag_tickTime + _timeout;
if (_deadlineAt >= 0) then {
    _end = _end min _deadlineAt;
};
if (diag_tickTime >= _end) exitWith {
    ["timeout", _callbackArgs] call _callback;
};

[{
    params ["_args", "_idPFH"];
    _args params ["_seq", "_deadline", "_callback", "_callbackArgs"];

    private _outcome = ("uksf" callExtension ["delivered", [_seq toFixed 0]])#0;
    if (_outcome == "pending" && {diag_tickTime < _deadline}) exitWith {};
    if (_outcome == "pending" || {diag_tickTime >= _deadline}) then {
        _outcome = "timeout";
    };

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    INFO_2("Delivery outcome for event %1: %2",_seq,_outcome);
    [_outcome, _callbackArgs] call _callback;
}, 0.5, [_seq, _end, _callback, _callbackArgs]] call CBA_fnc_addPerFrameHandler;
