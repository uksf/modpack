#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Asks lifecycle to end or restart the mission. Lifecycle owns the
        capture and the command. A repeated or lower goal is a no-op there.

    Parameter(s):
        0: Transition, "end" or "restart" <STRING>

    Return Value:
        None

    Example:
        ["restart"] call uksf_persistence_fnc_saveAndEndMission
*/
params [["_transition", "end", [""]]];

if !(_transition in ["end", "restart"]) exitWith {
    WARNING_1("Unknown mission transition: %1",_transition);
};

[_transition] call EFUNC(lifecycle,request);
