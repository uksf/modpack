#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues the terminal command once close has completed. Shutdown issues
        #shutdown. An accepted #restart raises commandIssued; a refused
        restart does not. An end ends the mission. A refused restart or an
        end that does not complete locks the mission until a shutdown
        request. The end wait stops at the close deadline.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_lifecycle_fnc_commandIssue
*/

if (GVAR(goal) isEqualTo "shutdown") exitWith {
    call FUNC(commandShutdown);
};

if (GVAR(goal) isEqualTo "restart") then {
    if (SERVER_COMMAND serverCommand "#restart") then {
        INFO("command #restart");
        [QGVAR(commandIssued), [GVAR(goal)]] call CBA_fnc_localEvent;
    } else {
        GVAR(locked) = true;
        ERROR("restart refused: locked");
    };
} else {
    INFO("command end");
    [] call BIS_fnc_endMissionServer;
};
if (GVAR(locked)) exitWith {};
[{
    params ["_args", "_idPFH"];
    if (!GVAR(ended) && {diag_tickTime < (_args select 0)}) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    if (!GVAR(ended)) then {
        GVAR(locked) = true;
        ERROR("end timeout: locked");
    };
}, 0, [(diag_tickTime + 5) min GVAR(phaseDeadlineAt)]] call CBA_fnc_addPerFrameHandler;
