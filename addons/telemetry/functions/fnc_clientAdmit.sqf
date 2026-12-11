#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Start local capture when the server admits this machine.

    Parameter(s):
        0: Run id <STRING>
        1: Producer id <NUMBER>
        2: Upload token, empty until the API answers <STRING>

    Return Value:
        None

    Example:
        ["run", 2, ""] call uksf_telemetry_fnc_clientAdmit
*/
params [["_runId", "", [""]], ["_producerId", 0, [0]], ["_token", "", [""]]];

if (_runId isEqualTo "" || {_producerId < 1}) exitWith {};
if (isServer && {!hasInterface}) exitWith {};

private _probe = "uksf" callExtension "telemetryStatus";
if (_probe isEqualTo "") exitWith {
    [_producerId] call FUNC(alertMissing);
    [QGVAR(admitAck), [_producerId, false]] call CBA_fnc_serverEvent;
};

private _role = "client";
if (!hasInterface && {!isServer}) then {
    _role = "hc";
};
private _started = [_runId, _producerId, _role] call FUNC(captureStart);
private _tokenStored = true;
if (_token isNotEqualTo "") then {
    private _result = "uksf" callExtension ["telemetryToken", [_token]];
    if (_result isEqualType []) then {_result = _result select 0};
    _tokenStored = _result isEqualTo "ok";
};
if (!_tokenStored) exitWith {};
if (_started || {missionNamespace getVariable [QGVAR(captureActive), false]}) then {
    [QGVAR(admitAck), [_producerId, _token isNotEqualTo ""]] call CBA_fnc_serverEvent;
};
