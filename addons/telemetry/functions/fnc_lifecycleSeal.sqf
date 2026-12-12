#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one producer seal during shutdown drain. A flush that
        contains a committed or duplicate receipt sends playerReady for
        that frozen player. An empty scan, a quarantine, an unlink, or a
        seal error is failed. The drain report is sent when every expected
        producer has a result.

    Parameter(s):
        0: Producer id <NUMBER>
        1: Seal status <STRING>
        2: Flush state <STRING>
        3: Dropped count <NUMBER>

    Return Value:
        None

    Example:
        [1, "sealed", "flushed", 0] call uksf_telemetry_fnc_lifecycleSeal
*/
params ["_producerId", "_sealStatus", "_flushState", "_dropped"];

diag_log format ["[UKSF telemetry] producer %1 seal=%2 flush=%3 dropped=%4", _producerId, _sealStatus, _flushState, _dropped];

if ((missionNamespace getVariable [QEGVAR(lifecycle,phase), ""]) isNotEqualTo "drain") exitWith {};
if ((missionNamespace getVariable [QEGVAR(lifecycle,goal), ""]) isNotEqualTo "shutdown") exitWith {};
if (isNil QGVAR(drainPending)) exitWith {};
if !(_producerId in GVAR(drainPending)) exitWith {};
if (_producerId in GVAR(drainSealed)) exitWith {};

private _receipt = (_flushState find "committed" >= 0) || {_flushState find "duplicate" >= 0};
private _empty = _flushState isEqualTo "" || {_flushState isEqualTo "timeout"} || {_flushState find "quarantine" >= 0} || {_flushState find "unlink" >= 0};
private _state = GVAR(admitState) getOrDefault [_producerId, []];
private _owner = _state param [0, -1];
private _uid = "";
{
    if (_x#1 isEqualTo _owner && {_x#2 isEqualTo "player"}) then {
        _uid = _x#0;
    };
} forEach (missionNamespace getVariable [QEGVAR(lifecycle,members), []]);

if (_receipt && {_uid isNotEqualTo ""} && {!(_uid in GVAR(readySent))}) then {
    GVAR(readySent) pushBack _uid;
    [QEGVAR(lifecycle,playerReady), ["telemetry", _uid]] call CBA_fnc_serverEvent;
};
if (_producerId isNotEqualTo 1 && {_sealStatus isNotEqualTo "sealed" || {_empty}}) then {
    GVAR(drainFailed) = true;
};

GVAR(drainSealed) pushBack _producerId;
if (GVAR(drainPending) findIf {!(_x in GVAR(drainSealed))} < 0) then {
    private _result = ["done", "failed"] select GVAR(drainFailed);
    [QEGVAR(lifecycle,report), ["telemetry", "drain", _result, ""]] call CBA_fnc_serverEvent;
};
