#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Accepts a terminal goal. Rank is end < restart < shutdown. The same
        or a lower goal is a no-op. A higher goal before capture closes
        upgrades in place. After capture closes a new request is refused.
        An accepted request increments the generation. This does not start
        a second save.

    Parameter(s):
        0: Goal, "end", "restart", or "shutdown" <STRING>

    Return Value:
        None

    Example:
        ["shutdown"] call uksf_lifecycle_fnc_request
*/
params [["_goal", "", [""]]];

if (!isServer) exitWith {
    [QGVAR(request), [_goal]] call CBA_fnc_serverEvent;
};
if !(_goal in ["end", "restart", "shutdown"]) exitWith {};

private _rank = ["end", "restart", "shutdown"];
private _current = _rank find GVAR(goal);
private _next = _rank find _goal;
if (GVAR(goal) isNotEqualTo "" && {_current >= _next}) exitWith {
    diag_log text format ["[LC] request ignored %1 during %2", _goal, GVAR(goal)];
};
if (GVAR(captureClosed)) exitWith {
    diag_log text format ["[LC] request refused %1 after capture", _goal];
};

GVAR(generation) = GVAR(generation) + 1;
GVAR(goal) = _goal;
diag_log text format ["[LC] request %1 generation %2", _goal, GVAR(generation)];

if (GVAR(goal) isEqualTo "shutdown" && {!GVAR(endingSent)} && {GVAR(phase) isNotEqualTo ""}) then {
    ["shutdown_ending"] call EFUNC(api,sendEvent);
    GVAR(endingSent) = true;
    diag_log text "[LC] event shutdown_ending";
};

if (GVAR(phase) isEqualTo "") then {
    ["admitStop"] call FUNC(phase);
};
