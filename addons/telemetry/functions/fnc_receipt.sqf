#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Reads the structured native flush result. A missing result, a
        malformed result, or an empty scan is an empty hashmap, never a success.

    Parameter(s):
        0: Structured flush result <STRING>

    Return Value:
        Receipt fields, or an empty hashmap <HASHMAP>

    Example:
        [_body] call uksf_telemetry_fnc_receipt
*/
params [["_body", "", [""]]];

private _receipt = createHashMap;
if (_body isEqualTo "") exitWith {_receipt};
if ((_body select [0, 1]) isNotEqualTo "[") exitWith {_receipt};

private _fields = parseSimpleArray _body;
if !(_fields isEqualType []) exitWith {_receipt};
if (count _fields < 5) exitWith {_receipt};

_fields params ["_status", "_sha", "_run", "_producer", "_seg"];
if !(_status isEqualType "") exitWith {_receipt};
if !(_sha isEqualType "") exitWith {_receipt};
if !(_run isEqualType "") exitWith {_receipt};
if !(_status in ["committed", "duplicate"]) exitWith {_receipt};
if (_status isEqualTo "" || {_sha isEqualTo ""} || {_run isEqualTo ""}) exitWith {_receipt};

private _producerText = if (_producer isEqualType "") then {_producer} else {if (_producer isEqualType 0) then {str _producer} else {""}};
if (_producerText isEqualTo "") exitWith {_receipt};
private _segNo = if (_seg isEqualType 0) then {_seg} else {if (_seg isEqualType "") then {parseNumber _seg} else {-1}};
if (_segNo <= 0) exitWith {_receipt};

_receipt set ["status", _status];
_receipt set ["sha256", _sha];
_receipt set ["run", _run];
_receipt set ["producer", _producerText];
_receipt set ["segNo", _segNo];
_receipt
