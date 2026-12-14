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
        reuses that capture, save and drain. After commitment a request is
        refused. An accepted request increments the generation.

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
    private _unit = allPlayers param [allPlayers findIf {owner _x isEqualTo _caller}, objNull];
    if (admin _caller <= 0 && {!(getPlayerUID _unit in WHITELIST)}) then {
        _goal = "";
        diag_log text format ["[LC] request unauthorised owner %1", _caller];
    };
};
if !(_goal in ["end", "restart", "shutdown"]) exitWith {};

private _rank = ["end", "restart", "shutdown"];
if (GVAR(goal) isNotEqualTo "" && {(_rank find GVAR(goal)) >= (_rank find _goal)}) exitWith {
    diag_log text format ["[LC] request ignored %1 during %2", _goal, GVAR(goal)];
};
if (GVAR(commandStarted)) exitWith {
    diag_log text format ["[LC] request refused %1 after command", _goal];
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
