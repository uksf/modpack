#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Claim a local entity before writing one of its event rows. A local entity this producer does not sample writes kind 12 and is enrolled first, so its identity precedes the row; a dead entity is claimed only when this producer has not written its identity.
    Parameter(s):
        0: Entity <OBJECT>
        1: UTC stamp for the enrolment rows, empty for a fresh stamp <ARRAY> (Optional, default [])
    Return Value:
        Whether the entity is local <BOOL>
    Example:
        [player] call uksf_telemetry_fnc_captureOwn
*/
params ["_unit", ["_stamp", []]];
if (!local _unit) exitWith {false};
if ((_unit getVariable [QGVAR(captureSerial), -1]) < 0 && {alive _unit || {(_unit getVariable [QGVAR(identity), []]) isEqualTo []}}) then {
    [_unit, true, _stamp] call FUNC(captureTrack);
};
true
