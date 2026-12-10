#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Poll token results and deliver admission messages.

    Parameter(s):
        0: Arguments <ARRAY>
        1: Per-frame handler id <NUMBER>

    Return Value:
        None

    Example:
        [uksf_collector_fnc_admitWatch, 0.5, []] call CBA_fnc_addPerFrameHandler
*/
params ["_args", "_idPFH"];

call FUNC(admitDeliver);
