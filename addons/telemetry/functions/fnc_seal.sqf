#include "..\script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Stops capture, seals the local spool once and sends one seal result
        [producer, word, final] to the lifecycle drain, where final is the
        last sealed segment [run, producer, segment, sha256] or empty. When
        upload is required the word is done only for a committed or duplicate
        receipt equal to final, polled until the deadline; otherwise it is
        done once sealed. A writer error, a seal that does not finish, or no
        matching receipt by the deadline is failed.
        A spool that was already sealed is not sealed again: the result is
        sent at once, done when its receipt matches final, otherwise sealed.
        A repeated request resends the result once it exists; while the
        first seal is still running its result answers both. A request that
        requires upload after a seal that did not upgrades that seal: the
        receipt is polled until the new deadline and a new result is sent.

    Parameter(s):
        0: Run id <STRING>
        1: Upload required <BOOL>
        2: Deadline seconds <NUMBER>

    Return Value:
        None

    Example:
        ["run", true, 45] call uksf_telemetry_fnc_seal
*/
params [["_runId", "", [""]], ["_upload", false, [false]], ["_deadline", 0, [0]]];

if (GVAR(sealStarted)) exitWith {
    if (_upload && {!GVAR(sealUpload)}) exitWith {
        GVAR(sealUpload) = true;
        GVAR(sealFlushUntil) = diag_tickTime + _deadline;
        INFO_1("seal upload upgrade producer %1",GVAR(sealArgs) select 0);
        if (GVAR(sealResult) isNotEqualTo []) then {
            GVAR(sealResult) = [];
            [FUNC(sealPoll), 0.1, GVAR(sealArgs)] call CBA_fnc_addPerFrameHandler;
        };
    };
    if (GVAR(sealResult) isNotEqualTo []) then {
        [QEGVAR(lifecycle,sealed), GVAR(sealResult)] call CBA_fnc_serverEvent;
    };
};
GVAR(sealStarted) = true;
GVAR(sealUpload) = _upload;
GVAR(sealFlushUntil) = diag_tickTime + _deadline;

call FUNC(captureStop);
private _producerId = missionNamespace getVariable [QGVAR(producerId), -1];
private _sealBegun = diag_tickTime;
private _sealedBefore = ((("uksf" callExtension ["telemetryStatus", []])#0) select [0, 9]) isEqualTo "[""sealed""";
INFO_3("seal begin producer %1 tick %2 sealed before %3",_producerId,_sealBegun,_sealedBefore);
if (!_sealedBefore) then {
    "uksf" callExtension ["telemetrySeal", []];
};

GVAR(sealArgs) = [_producerId, _runId, diag_tickTime + ([10, 10 min _deadline] select _upload), _sealBegun, _sealedBefore];
[FUNC(sealPoll), 0.1, GVAR(sealArgs)] call CBA_fnc_addPerFrameHandler;
