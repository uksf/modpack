#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Parses the native telemetry flush body. A missing field, a malformed
        body, or an empty scan is an empty hashmap, never a success.

    Parameter(s):
        0: Flush body <STRING>

    Return Value:
        Receipt fields, or an empty hashmap <HASHMAP>

    Example:
        [_body] call uksf_telemetry_fnc_receipt
*/
params [["_body", "", [""]]];

private _receipt = createHashMap;
if (_body isEqualTo "" || {(_body select [0, 1]) isNotEqualTo "{"}) exitWith {_receipt};

private _fnc_raw = {
    params ["_key"];
    private _at = _body find format ["""%1""", _key];
    if (_at < 0) exitWith {""};
    private _rest = _body select [_at + count _key + 2];
    private _colon = _rest find ":";
    if (_colon < 0) exitWith {""};
    _rest = _rest select [_colon + 1];
    if ((_rest select [0, 1]) isEqualTo " ") then {
        _rest = _rest select [1];
    };
    private _end = _rest find ",";
    private _brace = _rest find "}";
    if (_end < 0 || {_brace >= 0 && {_brace < _end}}) then {
        _end = _brace;
    };
    if (_end < 0) exitWith {""};
    _rest select [0, _end]
};

private _status = ["status"] call _fnc_raw;
private _sha = ["sha256"] call _fnc_raw;
private _run = ["run"] call _fnc_raw;
private _producer = ["producer"] call _fnc_raw;
private _seg = ["segNo"] call _fnc_raw;
if (_status isEqualTo "" || {_sha isEqualTo ""} || {_run isEqualTo ""} || {_producer isEqualTo ""} || {_seg isEqualTo ""}) exitWith {_receipt};
if ((_status select [0, 1]) isNotEqualTo """") exitWith {_receipt};
if ((_sha select [0, 1]) isNotEqualTo """") exitWith {_receipt};
if ((_run select [0, 1]) isNotEqualTo """") exitWith {_receipt};

_receipt set ["status", _status select [1, count _status - 2]];
_receipt set ["sha256", _sha select [1, count _sha - 2]];
_receipt set ["run", _run select [1, count _run - 2]];
if ((_producer select [0, 1]) isEqualTo """") then {
    _receipt set ["producer", _producer select [1, count _producer - 2]];
} else {
    _receipt set ["producer", _producer];
};
_receipt set ["segNo", parseNumber _seg];
if ((_receipt get "segNo") <= 0) exitWith {createHashMap};
_receipt
