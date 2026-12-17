#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one treatment row on the medic's machine when an ACE treatment action completes or is cancelled.
    Parameter(s):
        0: ACE treatment event arguments: medic, patient, body part, treatment class, item user, used item <ARRAY>
        1: Completed, 1 or 0 <NUMBER>
    Return Value:
        None
    Example:
        [[player, cursorObject, "LeftArm", "BasicBandage", player, "ACE_fieldDressing"], 1] call uksf_telemetry_fnc_captureTreatment
*/
params ["_arguments", "_completed"];
COST_START
_arguments params ["_medic", "_patient", "_bodyPart", "_classname", "", "_usedItem"];
[44, [netId _medic, netId _patient, _bodyPart, _classname, _usedItem, _completed]] call FUNC(eventEmit);
COST_END("medical")
