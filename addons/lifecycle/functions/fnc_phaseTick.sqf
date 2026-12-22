#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Advances the phase when every participant has a terminal result and,
        for drain, the drain is settled. The drain releases players on every
        tick, whatever the participants have reported. A working report holds
        capture open past its deadline. At the deadline a participant without a terminal
        result is failed with detail timeout. A shutdown whose drain did not
        require upload runs that drain again, then close. close issues the
        terminal command.

    Parameter(s):
        0: Phase name and token <ARRAY>

    Return Value:
        true when the tick for that phase is finished <BOOL>

    Example:
        ["capture", 1] call uksf_lifecycle_fnc_phaseTick
*/
params ["_phase", "_token"];

if (GVAR(phase) isNotEqualTo _phase || {GVAR(phaseToken) isNotEqualTo _token}) exitWith {true};

private _bucket = GVAR(reports) getOrDefault [_phase, createHashMap];
private _pending = [];
{
    private _known = (_bucket getOrDefault [_x, []]) param [0, ""];
    if (_known isNotEqualTo "done" && {_known isNotEqualTo "failed"}) then {
        _pending pushBack _x;
    };
} forEach GVAR(participants);
private _complete = _pending isEqualTo [];
if (_phase isEqualTo "drain") then {
    private _settled = call FUNC(drainTick);
    _complete = _complete && _settled;
};
private _held = _phase isEqualTo "capture" && {
    GVAR(participants) findIf {((_bucket getOrDefault [_x, []]) param [0, ""]) isEqualTo "working"} >= 0
};
if (!_complete && {diag_tickTime < GVAR(phaseDeadlineAt) || {_held}}) exitWith {false};

if (!_complete) then {
    if (_phase isEqualTo "drain") then {
        call FUNC(drainExpire);
    };
    {
        [_x, _phase, "failed", "timeout"] call FUNC(participantReport);
    } forEach _pending;
};
if (_phase isEqualTo "capture") then {
    GVAR(captureClosed) = true;
};

private _secondDrain = _phase isEqualTo "shutdown" && {GVAR(goal) isEqualTo "shutdown"} && {!isNil QGVAR(drain)} && {!(GVAR(drain) get "upload")};
if (_secondDrain) exitWith {
    ["drain"] call FUNC(phaseEnter);
    true
};
if (_phase isEqualTo "close") exitWith {
    call FUNC(commandIssue);
    true
};
if ("shutdown" in GVAR(reports) && {_phase isNotEqualTo "shutdown"}) exitWith {
    ["close"] call FUNC(phaseEnter);
    true
};
private _order = ["admitStop", "freeze", "capture", "drain", "shutdown", "close"];
[_order select ((_order find _phase) + 1)] call FUNC(phaseEnter);
true
