#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Handle the server's answer to a hello. An answer that does not match the run and producer of the capture that is running, opening or sealed is ignored before it changes anything. Before seal, apply the area snapshot the answer carries, so capture starts with the server's switches. Start local capture if it is not running, then store the token once one arrives.
        A machine without the extension reports it and stops its hellos, as does any refused open except busy. A pending open keeps the hellos going until the writer opens, and capture start reports it open with an immediate hello; an open that answers ok is reported with an immediate hello. A headless client stops its hellos once its capture has opened.
        A player client hands the token and its upload URL to the extension, which persists both off the game thread and uploads to that URL. Each answer reads the token state from telemetryStatus: stored stops the hellos after one last hello, pending waits for the next answer, none or failed hands the token over again.
        After seal no capture is opened, but a player client whose capture opened still takes its token, so its sealed spool can upload.

    Parameter(s):
        0: Run id <STRING>
        1: Producer id <NUMBER>
        2: Upload token, empty until the API answers <STRING>
        3: Upload URL of the API that issued the token, empty when it has none <STRING>
        4: Disabled areas in the server snapshot <ARRAY>
        5: Snapshot revision <NUMBER>

    Return Value:
        None

    Example:
        ["run", 2, "", "", [], 0] call uksf_telemetry_fnc_clientAdmit
*/
params [["_runId", "", [""]], ["_producerId", 0, [0]], ["_token", "", [""]], ["_uploadUrl", "", [""]], ["_disabled", [], [[]]], ["_revision", 0, [0]]];

if (isServer || {_runId isEqualTo ""} || {_producerId < 2} || {GVAR(admitDone)}) exitWith {};
private _current = if (GVAR(captureActive) || {GVAR(sealStarted)}) then {
    [GVAR(runId), missionNamespace getVariable [QGVAR(producerId), 0]]
} else {
    missionNamespace getVariable [QGVAR(captureOpening), []]
};
if (_current isNotEqualTo [] && {_current isNotEqualTo [_runId, _producerId]}) exitWith {};
if (!GVAR(sealStarted)) then {[_disabled, _revision] call FUNC(applyAreas)};

if (!GVAR(captureActive) && {!GVAR(sealStarted)}) then {
    private _probe = "uksf" callExtension "telemetryStatus";
    if (_probe isEqualTo "") exitWith {
        GVAR(admitDone) = true;
        [_producerId] call FUNC(alertMissing);
    };
    if ((_probe select [0, 1]) == "[") then {
        [(parseSimpleArray _probe) param [11, ""]] call FUNC(captureLimit);
    };
    private _result = [_runId, _producerId, ["hc", "client"] select hasInterface] call FUNC(captureStart);
    if (_result isEqualTo "ok") exitWith {
        call FUNC(clientHello);
    };
    if !(_result in ["error: busy", "pending"]) then {GVAR(admitDone) = true};
};

if (GVAR(admitDone) || {GVAR(runId) isNotEqualTo _runId} || {(missionNamespace getVariable [QGVAR(producerId), 0]) isNotEqualTo _producerId}) exitWith {};
if (!hasInterface) exitWith {GVAR(admitDone) = true};
if (_token isEqualTo "" || {!GVAR(captureActive) && {!GVAR(sealStarted)}}) exitWith {};

private _status = ["telemetryStatus", []] call FUNC(admitExtension);
private _tokenState = if ((_status select [0, 1]) == "[") then {(parseSimpleArray _status) param [13, "none"]} else {"none"};
if (_tokenState isEqualTo "stored") exitWith {
    GVAR(tokenStored) = true;
    GVAR(admitDone) = true;
    call FUNC(clientHello);
};
if (_tokenState in ["none", "failed"]) then {
    ["telemetryToken", [_token, _uploadUrl]] call FUNC(admitExtension);
};
