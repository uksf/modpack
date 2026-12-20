#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Accepts a terminal goal. A client call is remote executed on the
        server, which authorises the server-observed caller: an admin, or a
        whitelisted player on that owner. A local server call, such as an API
        command, needs no caller. Rank is end < restart < shutdown. The same
        or a lower goal is a no-op. A higher goal upgrades in place until the
        terminal command is committed, including while a save is active; it
        reuses that capture and save, and a shutdown accepted after a restart
        drain began runs the shutdown drain before the command. An upgrade
        during the shutdown phase reports the save stages the shutdown goal
        missed. After commitment a request is refused, except a shutdown
        whose #shutdown was refused, which issues #shutdown again. An
        accepted request increments the generation and reports the goal to
        the API. When the goal first becomes shutdown,
        fresh or upgraded, shutdownStarted is raised on every machine.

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
    ["shutdown"] call FUNC(command);
};

private _rank = ["end", "restart", "shutdown"];
if (GVAR(goal) isNotEqualTo "" && {(_rank find GVAR(goal)) >= (_rank find _goal)}) exitWith {
    INFO_2("request ignored %1 during %2",_goal,GVAR(goal));
};
if (GVAR(commandStarted)) exitWith {
    WARNING_1("request refused %1 after command",_goal);
};

GVAR(generation) = GVAR(generation) + 1;
GVAR(goal) = _goal;
["goal", [["goal", _goal]]] call FUNC(report);
INFO_2("request %1 generation %2",_goal,GVAR(generation));
if (_goal isEqualTo "shutdown") then {
    [QGVAR(shutdownStarted), []] call CBA_fnc_globalEvent;
};

if (GVAR(goal) isEqualTo "shutdown" && {!GVAR(endingSent)} && {GVAR(phase) isNotEqualTo ""}) then {
    ["shutdown_ending"] call EFUNC(api,sendEvent);
    GVAR(endingSent) = true;
    INFO("event shutdown_ending");
};

if (GVAR(phase) isEqualTo "") then {
    ["admitStop"] call FUNC(phase);
};
if (GVAR(phase) isEqualTo "shutdown") then {
    ["enter"] call FUNC(command);
};
