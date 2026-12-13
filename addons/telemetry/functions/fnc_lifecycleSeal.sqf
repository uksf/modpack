#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one frozen producer seal during shutdown drain. A committed
        or duplicate receipt, or a seal failure, releases that player at once.
        An empty scan is a failure, including the dedicated server. The drain
        report is one result after every frozen producer has a receipt or a
        failure. A producer that was not frozen is ignored.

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
if (GVAR(drainReported)) exitWith {};
if (isNil QGVAR(drainRoster)) exitWith {};
private _entry = GVAR(drainRoster) select {_x select 0 isEqualTo _producerId};
if (_entry isEqualTo []) exitWith {};
if (_producerId in GVAR(drainReceipts) || {_producerId in GVAR(drainFailedIds)}) exitWith {};

_entry = _entry select 0;
_entry params ["", "_uid", "_role"];
private _receipt = (_flushState find "committed" >= 0) || {_flushState find "duplicate" >= 0};
private _empty = _flushState isEqualTo "" || {_flushState isEqualTo "timeout"} || {_flushState find "quarantine" >= 0} || {_flushState find "unlink" >= 0};
private _failed = _sealStatus isNotEqualTo "sealed" || {_empty};

private _fnc_release = {
    if (_role isEqualTo "player" && {_uid isNotEqualTo ""} && {GVAR(readySent) find _uid < 0}) then {
        GVAR(readySent) pushBack _uid;
        [QEGVAR(lifecycle,playerReady), ["telemetry", _uid]] call CBA_fnc_serverEvent;
    };
};

if (_receipt && {_sealStatus isEqualTo "sealed"}) then {
    GVAR(drainReceipts) pushBack _producerId;
    call _fnc_release;
} else {
    GVAR(drainFailedIds) pushBack _producerId;
    GVAR(drainFailed) = true;
    call _fnc_release;
};

private _settled = GVAR(drainReceipts) + GVAR(drainFailedIds);
if (GVAR(drainRoster) findIf {!((_x select 0) in _settled)} >= 0) exitWith {};
GVAR(drainReported) = true;
private _result = ["done", "failed"] select GVAR(drainFailed);
[QEGVAR(lifecycle,report), ["telemetry", "drain", _result, ""]] call CBA_fnc_serverEvent;
