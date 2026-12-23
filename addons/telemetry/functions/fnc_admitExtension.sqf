#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Call a telemetry extension command and return the result string, or a parsed SQF array when requested.

    Parameter(s):
        0: Command name <STRING>
        1: Arguments <ARRAY>
        2: Parse bracketed result as a simple array <BOOL> (Optional, default false)

    Return Value:
        Result string, empty when the extension did not answer; or parsed array, empty when the answer is not a bracketed array <STRING|ARRAY>

    Example:
        ["telemetryTokenResult", [2]] call uksf_telemetry_fnc_admitExtension
*/
params [["_command", "", [""]], ["_arguments", [], [[]]], ["_asArray", false, [false]]];

private _result = "uksf" callExtension [_command, _arguments];
if (_result isEqualType []) then {
    _result = _result param [0, ""];
};
if !(_result isEqualType "") then {_result = ""};
if (!_asArray) exitWith {_result};
if ((_result select [0, 1]) isEqualTo "[") exitWith {parseSimpleArray _result};
[]
