#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Record that a machine received its admission message.

    Parameter(s):
        0: Producer id <NUMBER>
        1: Message carried a token <BOOL>

    Return Value:
        None

    Example:
        [2, false] call uksf_telemetry_fnc_admitAck
*/
params [["_producerId", 0, [0]], ["_hadToken", false, [false]]];

private _state = GVAR(admitState) get _producerId;
if (isNil "_state") exitWith {};
_state set [5, true];
if (_hadToken) then {
    _state set [4, true];
};
