#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Start local capture when the server admits this machine. An admission after seal is refused.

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
if (missionNamespace getVariable [QGVAR(sealStarted), false]) exitWith {};

private _probe = "uksf" callExtension "telemetryStatus";
if (_probe isEqualTo "") exitWith {
    [_producerId] call FUNC(alertMissing);
    [QGVAR(admitAck), [_producerId, false]] call CBA_fnc_serverEvent;
};
if ((_probe select [0, 1]) == "[") then {
    [((parseSimpleArray _probe) param [11, ""])] call FUNC(captureLimit);
};

private _role = "client";
if (!hasInterface && {!isServer}) then {
    _role = "hc";
};
GVAR(pendingToken) = [_runId, _producerId, _token];
[_runId, _producerId, _role] call FUNC(captureStart);
