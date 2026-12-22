#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Issues #shutdown. A refusal locks the mission. The next shutdown
        request issues #shutdown again.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_lifecycle_fnc_commandShutdown
*/

if (SERVER_COMMAND serverCommand "#shutdown") exitWith {
    INFO_1("command #shutdown %1",diag_tickTime);
};
GVAR(locked) = true;
ERROR("shutdown refused: locked");
