#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Send admission to each connected machine and forward a token when it arrives. An empty acknowledgement does not retire a token-bearing admission. A failed token issue stays pending and is retried until success, disconnect or seal.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_admitDeliver
*/
if (!isServer || {GVAR(runId) isEqualTo ""} || {missionNamespace getVariable [QGVAR(sealStarted), false]}) exitWith {};

private _producerIds = keys GVAR(admitState);
{
    private _producerId = _x;
    private _state = GVAR(admitState) get _producerId;
    if (!isNil "_state") then {
        _state params ["_owner", "_headless", "_token", "_emptySent", "_tokenSent", "_acked", "_lastSend"];
        private _tokenAcked = _state param [7, false];
        private _lastIssue = _state param [8, -1];
        if (_token isEqualTo "error") then {
            _token = "";
            _state set [2, ""];
        };
        if (!_headless && {_token isEqualTo ""}) then {
            private _result = ["telemetryTokenResult", [_producerId]] call FUNC(admitExtension);
            if ((_result select [0, 6]) isEqualTo "token:") then {
                _token = _result select [6];
                _state set [2, _token];
            } else {
                if (_result isNotEqualTo "pending") then {
                    if (_lastIssue < 0 || {diag_tickTime - _lastIssue >= 2}) then {
                        ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
                        _state set [8, diag_tickTime];
                    };
                };
            };
        };

        private _haveToken = _token isNotEqualTo "";
        private _unit = objNull;
        {
            if (owner _x isEqualTo _owner) exitWith {_unit = _x};
        } forEach (allPlayers + entities "HeadlessClient_F");

        private _finished = if (_headless) then {_acked} else {_tokenAcked};
        if (_finished) then {
            GVAR(admitState) deleteAt _producerId;
        } else {
            private _due = _lastSend < 0 || {diag_tickTime - _lastSend >= 2};
            private _shouldSend = if (_haveToken) then {
                !_tokenSent || {!_tokenAcked && {_due}}
            } else {
                !_emptySent || {!_acked && {_due}}
            };
            if (!isNull _unit && {_shouldSend}) then {
                private _payload = "";
                if (_haveToken) then {_payload = _token};
                [QGVAR(admit), [GVAR(runId), _producerId, _payload], _unit] call CBA_fnc_targetEvent;
                _state set [3, true];
                if (_haveToken) then {_state set [4, true]};
                _state set [6, diag_tickTime];
            };
        };
    };
} forEach _producerIds;
