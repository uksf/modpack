#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sends one lifecycle transition to the API. A phase report carries the
        current goal and phase. A producer report carries the producer id and
        either its role, when capture opens, or its seal word, when it seals
        or fails. Each call sends one event.

    Parameter(s):
        0: Kind, "phase" or "producer" <STRING>
        1: Producer arguments [id, "role" or "seal", value] <ARRAY>

    Return Value:
        None

    Example:
        ["phase"] call uksf_lifecycle_fnc_report
*/
params ["_kind", ["_args", []]];

if (!isServer) exitWith {};

if (_kind isEqualTo "phase") exitWith {
    ["lifecycle", createHashMapFromArray [["goal", GVAR(goal)], ["phase", GVAR(phase)]]] call EFUNC(api,sendEvent);
    INFO_2("event lifecycle %1 %2",GVAR(goal),GVAR(phase));
};

if (_kind isNotEqualTo "producer") exitWith {};

_args params ["_id", "_field", "_value"];
private _data = createHashMapFromArray [["id", _id]];
_data set [_field, _value];
["lifecycle_producer", _data] call EFUNC(api,sendEvent);
INFO_3("event lifecycle_producer %1 %2 %3",_id,_field,_value);
