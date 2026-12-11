#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Call a telemetry extension command and return the result string.

    Parameter(s):
        0: Command name <STRING>
        1: Arguments <ARRAY>

    Return Value:
        Result string, empty when the extension did not answer <STRING>

    Example:
        ["telemetryTokenResult", [2]] call uksf_telemetry_fnc_admitExtension
*/
params [["_command", "", [""]], ["_arguments", [], [[]]]];

private _result = "uksf" callExtension [_command, _arguments];
if (_result isEqualType []) then {
    _result = _result select 0;
};
if (_result isEqualType "") exitWith {_result};
""
