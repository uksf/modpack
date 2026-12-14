#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Handle the server's answer to a hello. Start local capture if it is not running, then store the token once one arrives.
        A machine without the extension reports it and stops its hellos, as does any refused open except busy or timeout. A newly open capture and a stored token are each reported with an immediate hello. A headless client stops its hellos once capture is open, a player client once its token is stored. An answer after seal, or for another run or producer, is ignored.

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

if (isServer || {_runId isEqualTo ""} || {_producerId < 2} || {GVAR(sealStarted)} || {GVAR(admitDone)}) exitWith {};

private _open = GVAR(captureActive);
if (!_open) then {
    private _probe = "uksf" callExtension "telemetryStatus";
    if (_probe isEqualTo "") then {
        GVAR(admitDone) = true;
        [_producerId] call FUNC(alertMissing);
    } else {
        if ((_probe select [0, 1]) == "[") then {
            [(parseSimpleArray _probe) param [11, ""]] call FUNC(captureLimit);
        };
        private _result = [_runId, _producerId, ["hc", "client"] select hasInterface] call FUNC(captureStart);
        _open = _result isEqualTo "ok";
        if (_open) then {
            call FUNC(clientHello);
        } else {
            if !(_result in ["error: busy", "error: timeout"]) then {GVAR(admitDone) = true};
        };
    };
};

if (!_open || {GVAR(runId) isNotEqualTo _runId} || {GVAR(producerId) isNotEqualTo _producerId}) exitWith {};
if (!hasInterface) exitWith {GVAR(admitDone) = true};
if (_token isEqualTo "" || {GVAR(tokenStored)}) exitWith {};
if ((["telemetryToken", [_token]] call FUNC(admitExtension)) isNotEqualTo "ok") exitWith {};
GVAR(tokenStored) = true;
GVAR(admitDone) = true;
call FUNC(clientHello);
