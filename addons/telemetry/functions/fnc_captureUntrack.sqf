#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        End this producer's sample of an entity that left locality. Kind 13 closes the earlier rows, and the entity returns to the pending ring until it is local again.
        The identity, seat, status and loadout baselines and the loadout keyframe time are cleared, because the next owner may record changes this producer never sees, so a later claim writes the entity's current state again.
    Parameter(s):
        0: Entity <OBJECT>
        1: UTC stamp <ARRAY> (Optional)
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureUntrack
*/
params ["_unit", ["_stamp", []]];
[13, [netId _unit], _stamp] call FUNC(eventEmit);
_unit setVariable [QGVAR(captureSerial), -1];
_unit setVariable [QGVAR(identityRaw), []];
_unit setVariable [QGVAR(seat), []];
_unit setVariable [QGVAR(status), []];
_unit setVariable [QGVAR(statusChecked), nil];
_unit setVariable [QGVAR(loadout), nil];
_unit setVariable [QGVAR(loadoutSnapshotTime), nil];
[_unit] call FUNC(capturePend);
