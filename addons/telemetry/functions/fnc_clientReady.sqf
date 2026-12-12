#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Store the pending token and acknowledge admission only after the token write succeeds. A failed write keeps the token for the resend.
    Parameter(s):
        0: Run identifier <STRING>
        1: Producer identifier <NUMBER>
    Return Value:
        None
    Example:
        ["run", 2] call uksf_telemetry_fnc_clientReady
*/
params ["_runId", "_producerId"];
private _pending = missionNamespace getVariable [QGVAR(pendingToken), []];
if !(_pending isEqualType []) exitWith {};
if (count _pending < 3) exitWith {};
if ((_pending select 0) isNotEqualTo _runId || {(_pending select 1) isNotEqualTo _producerId}) exitWith {};
private _token = _pending select 2;
private _stored = _token isEqualTo "";
if (!_stored) then {
    private _result = "uksf" callExtension ["telemetryToken", [_token]];
    if (_result isEqualType []) then {_result = _result select 0};
    _stored = _result isEqualTo "ok";
};
if (!_stored) exitWith {};
GVAR(pendingToken) = [];
[QGVAR(admitAck), [_producerId, _token isNotEqualTo ""]] call CBA_fnc_serverEvent;
