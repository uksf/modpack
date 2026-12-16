#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Answer a client hello, sent with remoteExecCall so the sender is remoteExecutedOwner. The uid, name and role (client or hc) come from the server's user info for that owner, because a headless client has no player uid of its own. A headless client's remoteExecCall reaches the server with remoteExecutedOwner 0, so then the sender's own clientOwner is used, and only when the server's user info marks that owner headless. Hellos are ignored until server capture runs and from an owner with no user info. Once the lifecycle phase has started, the same boundary that closes play admission, only a connection that already holds a producer is answered, so it can still receive its upload token; no producer is allocated.
        A new connection gets the next producer id, kind 26 and, unless it is a headless client, an upload token request. A known connection keeps its producer id. A different connection on a known owner is a replacement: the old producer departs first and the replacement gets its own.
        A hello for the owner's producer records its capture as open only when the lifecycle drain accepts it: before the freeze, which takes it from the capture membership, or as a drain join after the freeze while the terminal command has not started, except in a shutdown phase after a drain that requires upload, so its spool is still awaited. The first hello that reports the open logs producer open with the owner and producer id before the drain is asked, whether or not the drain accepts it. A refused open is not recorded, and a later hello asks again without logging again. A hello that reports its token stored gets no answer. Until the token is stored the server polls the token result, reissues a failed request, and replies with the run, the producer id, and the token and its upload URL once issued, empty before that. The upload URL is the public address of the API that issued the token, so the client uploads to that API.

    Parameter(s):
        0: Producer id the client holds, 0 for none <NUMBER>
        1: Client capture is open <BOOL>
        2: Client token is stored <BOOL>
        3: Sender's clientOwner <NUMBER>

    Return Value:
        None

    Example:
        [0, false, false, clientOwner] remoteExecCall ["uksf_telemetry_fnc_admitHello", 2]
*/
params [["_held", 0, [0]], ["_open", false, [false]], ["_stored", false, [false]], ["_senderOwner", 0, [0]]];

if (!isServer || {!GVAR(captureActive) && {!GVAR(sealStarted)}}) exitWith {};
private _owner = [remoteExecutedOwner, _senderOwner] select (remoteExecutedOwner isEqualTo 0);
if (_owner < 3) exitWith {};
private _connection = EGVAR(lifecycle,connections) getOrDefault [_owner, []];
if (_connection isEqualTo []) exitWith {};
_connection params ["_connectionJoin", "_info"];
if (_info isEqualTo []) then {
    _info = getUserInfo _connectionJoin;
    _connection set [1, _info];
};
_info params [["_join", ""], "", ["_uid", ""], "", ["_name", ""], "", "", ["_headless", false]];
if (_uid isEqualTo "" || {remoteExecutedOwner isEqualTo 0 && {!_headless}}) exitWith {};
private _role = ["client", "hc"] select _headless;

private _state = GVAR(admitted) getOrDefault [_owner, []];
if (_state isNotEqualTo [] && {(_state select 4) isNotEqualTo _join}) then {
    [0, "", "", false, _owner, _state select 4] call FUNC(admitLeave);
    _state = [];
};
if (_state isEqualTo [] && {GVAR(sealStarted) || {(missionNamespace getVariable [QEGVAR(lifecycle,phase), ""]) isNotEqualTo ""}}) exitWith {};
if (_state isEqualTo []) then {
    private _producerId = GVAR(nextProducer);
    GVAR(nextProducer) = _producerId + 1;
    _state = [_producerId, _role, false, "", _join, ""];
    GVAR(admitted) set [_owner, _state];
    [26, [_producerId, _owner, _uid, _name, _role]] call FUNC(eventEmit);
    if (_role isEqualTo "client") then {
        ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
    };
};
_state params ["_producerId", "_admittedRole", "_wasOpen", "_token", "", ["_uploadUrl", ""], ["_openLogged", false]];
if (_held isEqualTo _producerId && {_open} && {!_wasOpen}) then {
    if (!_openLogged) then {
        INFO_2("producer open %1 %2",_owner,_producerId);
        _state set [6, true];
    };
    if (["join", [_owner, _producerId]] call EFUNC(lifecycle,drain)) then {
        _state set [2, true];
    };
};
if (_held isEqualTo _producerId && {_stored}) exitWith {};

if (_admittedRole isEqualTo "client" && {_token isEqualTo ""}) then {
    private _result = ["telemetryTokenResult", [_producerId]] call FUNC(admitExtension);
    if ((_result select [0, 1]) isEqualTo "[") then {
        (parseSimpleArray _result) params [["_issued", "", [""]], ["_url", "", [""]]];
        _token = _issued;
        _uploadUrl = _url;
        _state set [3, _token];
        _state set [5, _uploadUrl];
    } else {
        if (_result isNotEqualTo "pending") then {
            ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
        };
    };
};
[QGVAR(admit), [GVAR(runId), _producerId, _token, _uploadUrl], _owner] call CBA_fnc_ownerEvent;
