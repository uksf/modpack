#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Send admission to each connected machine and forward a token when it arrives. Stops once seal has started.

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
        if (!_headless && {_token isEqualTo ""}) then {
            private _result = ["telemetryTokenResult", [_producerId]] call FUNC(admitExtension);
            if ((_result select [0, 6]) isEqualTo "token:") then {
                _token = _result select [6];
            } else {
                if (_result isNotEqualTo "pending") then {
                    _token = "error";
                };
            };
            _state set [2, _token];
        };

        private _haveToken = _token isNotEqualTo "" && {_token isNotEqualTo "error"};
        if (_haveToken && {!_tokenSent} && {_acked}) then {
            _state set [5, false];
            _acked = false;
        };

        private _unit = objNull;
        {
            if (owner _x isEqualTo _owner) exitWith {_unit = _x};
        } forEach (allPlayers + entities "HeadlessClient_F");

        private _payloadSent = if (_haveToken) then {_tokenSent} else {_emptySent};
        private _finished = _acked && {_headless || {_token isEqualTo "error"} || {_haveToken && {_tokenSent}}};
        if (_finished) then {
            GVAR(admitState) deleteAt _producerId;
        } else {
            private _due = _lastSend < 0 || {diag_tickTime - _lastSend >= 2};
            if (!isNull _unit && {!_payloadSent || {!_acked && {_due}}}) then {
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
