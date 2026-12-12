#include "script_component.hpp"

[{
    if (GVAR(phase) isEqualTo "" && {!GVAR(admitting)}) then {
        GVAR(admitting) = true;
    };
}, [], 120] call CBA_fnc_waitAndExecute;
