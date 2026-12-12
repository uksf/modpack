#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Join-to-play gate. Play is open only while admitting is true and the
        mission is not locked. #lock is not the gate. A refused end or restart
        stays locked.

    Parameter(s):
        None

    Return Value:
        True when a join may enter play <BOOL>

    Example:
        call uksf_lifecycle_fnc_canPlay
*/

GVAR(admitting) && {!GVAR(locked)}
