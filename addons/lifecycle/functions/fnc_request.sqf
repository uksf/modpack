#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Accepts a terminal goal. A client call is remote executed on the
        server, which authorises the server-observed caller: an admin, or a
        whitelisted player on that owner. A local server call needs no caller.
        Rank is end < restart < shutdown. The same
        or a lower goal is a no-op. A higher goal upgrades in place until
        close is entered, including while a save is active; it reuses that
        capture and save, and a shutdown accepted after a restart drain began
        runs the shutdown drain before close. After close has been entered a
        request is refused, except a shutdown while the mission is locked. A
        lock means the terminal command failed. After a refused #shutdown it
        issues #shutdown again. After a failed end or restart it runs the
        shutdown drain and then close, and the save is not repeated. An
        accepted request increments the generation and reports the goal. When
        the goal first becomes shutdown, fresh or upgraded, shutdownStarted is
        raised on every machine.

    Parameter(s):
        0: Goal, "end", "restart", or "shutdown" <STRING>

    Return Value:
        None

    Example:
        ["shutdown"] call uksf_lifecycle_fnc_request
*/
params [["_goal", "", [""]]];

if (!isServer) exitWith {
    [_goal] remoteExecCall [QFUNC(request), 2];
};
if (isRemoteExecuted) then {
    private _caller = remoteExecutedOwner;
    private _identity = [_caller] call FUNC(connection);
    private _uid = if (_identity isEqualTo []) then {""} else {(getUserInfo (_identity#1)) param [2, ""]};
    if (admin _caller <= 0 && {!(_uid in WHITELIST)}) then {
        _goal = "";
        WARNING_1("request unauthorised owner %1",_caller);
    };
};
if !(_goal in ["end", "restart", "shutdown"]) exitWith {};

if (_goal isEqualTo "shutdown" && {GVAR(goal) isEqualTo "shutdown"} && {GVAR(locked)}) exitWith {
    WARNING("request shutdown retry after refusal");
    call FUNC(commandShutdown);
};

private _rank = ["end", "restart", "shutdown"];
if (GVAR(goal) isNotEqualTo "" && {(_rank find GVAR(goal)) >= (_rank find _goal)}) exitWith {
    INFO_2("request ignored %1 during %2",_goal,GVAR(goal));
};
private _recover = _goal isEqualTo "shutdown" && {GVAR(locked)};
if (GVAR(commandStarted) && {!_recover}) exitWith {
    WARNING_1("request refused %1 after command",_goal);
};

GVAR(generation) = GVAR(generation) + 1;
GVAR(goal) = _goal;
["goal", [["goal", _goal]]] call FUNC(report);
INFO_2("request %1 generation %2",_goal,GVAR(generation));
if (_goal isEqualTo "shutdown") then {
    [QGVAR(shutdownStarted), []] call CBA_fnc_globalEvent;
};

if (_recover) exitWith {
    GVAR(locked) = false;
    ["drain"] call FUNC(phaseEnter);
};
if (GVAR(phase) isEqualTo "") then {
    ["admitStop"] call FUNC(phaseEnter);
};
