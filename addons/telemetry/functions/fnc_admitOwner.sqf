#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Assign the next producer id and ask the local API for a client token.

    Parameter(s):
        0: Machine owner <NUMBER>
        1: Player uid <STRING>
        2: Player name <STRING>

    Return Value:
        None

    Example:
        [3, "uid", "Name"] call uksf_telemetry_fnc_admitOwner
*/
params [["_owner", 0, [0]], ["_uid", "", [""]], ["_name", "", [""]]];

if (_name isEqualTo "__SERVER__" || {_uid isEqualTo ""} || {_owner < 3}) exitWith {};
if (GVAR(runId) isEqualTo "") exitWith {};

private _known = GVAR(admitted) getOrDefault [_owner, []];
if (_known isNotEqualTo [] && {diag_tickTime - (_known select 1) < 5}) exitWith {};
if (_known isNotEqualTo []) then {
    GVAR(admitState) deleteAt (_known select 0);
};

private _unit = objNull;
{
    if (owner _x isEqualTo _owner) exitWith {_unit = _x};
} forEach (allPlayers + entities "HeadlessClient_F");
private _headless = (_uid select [0, 2]) isEqualTo "HC";
if (!_headless && {!isNull _unit}) then {
    _headless = _unit isKindOf "HeadlessClient_F";
};

private _producerId = GVAR(nextProducer);
GVAR(nextProducer) = _producerId + 1;
GVAR(admitted) set [_owner, [_producerId, diag_tickTime]];

private _token = "";
if (!_headless) then {
    private _issued = ["telemetryIssueToken", [GVAR(runId), _producerId]] call FUNC(admitExtension);
    if (_issued isNotEqualTo "pending") then {
        _token = "error";
    };
};
GVAR(admitState) set [_producerId, [_owner, _headless, _token, false, false, false, -1]];
[26, [_producerId, _owner, _uid, _name, ["client", "hc"] select _headless]] call FUNC(eventEmit);
call FUNC(admitDeliver);
