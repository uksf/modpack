#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Answer a client hello, sent with remoteExecCall so the sender is remoteExecutedOwner. Hellos are ignored until server capture runs and after seal.
        A new owner gets the next producer id, kind 26 and, unless it is a headless client, an upload token request. A known owner keeps its producer id.
        A hello for the owner's producer records whether its capture is open and whether its token is stored. Until the token is stored the server polls the token result, reissues a failed request, and replies with the run, the producer id and the token once issued, empty before that.

    Parameter(s):
        0: Player uid <STRING>
        1: Player name <STRING>
        2: Role, client or hc <STRING>
        3: Producer id the client holds, 0 for none <NUMBER>
        4: Client capture is open <BOOL>
        5: Client token is stored <BOOL>

    Return Value:
        None

    Example:
        ["uid", "Name", "client", 0, false, false] remoteExecCall ["uksf_telemetry_fnc_admitHello", 2]
*/
params [["_uid", "", [""]], ["_name", "", [""]], ["_role", "client", [""]], ["_held", 0, [0]], ["_open", false, [false]], ["_stored", false, [false]]];

if (!isServer || {!GVAR(captureActive)} || {GVAR(sealStarted)} || {_uid isEqualTo ""} || {!(_role in ["client", "hc"])}) exitWith {};
private _owner = remoteExecutedOwner;
if (_owner < 3) exitWith {};

private _state = GVAR(admitted) getOrDefault [_owner, []];
if (_state isEqualTo []) then {
    private _producerId = GVAR(nextProducer);
    GVAR(nextProducer) = _producerId + 1;
    _state = [_producerId, _role, false, false, ""];
    GVAR(admitted) set [_owner, _state];
    [26, [_producerId, _owner, _uid, _name, _role]] call FUNC(eventEmit);
    if (_role isEqualTo "client") then {
        ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
    };
};
_state params ["_producerId", "_admittedRole", "_wasOpen", "", "_token"];
if (_held isEqualTo _producerId) then {
    _state set [2, _wasOpen || _open];
    _state set [3, _stored];
};
if (_held isEqualTo _producerId && {_stored}) exitWith {};

if (_admittedRole isEqualTo "client" && {_token isEqualTo ""}) then {
    private _result = ["telemetryTokenResult", [_producerId]] call FUNC(admitExtension);
    if ((_result select [0, 6]) isEqualTo "token:") then {
        _token = _result select [6];
        _state set [4, _token];
    } else {
        if (_result isNotEqualTo "pending") then {
            ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
        };
    };
};
[QGVAR(admit), [GVAR(runId), _producerId, _token], _owner] call CBA_fnc_ownerEvent;
