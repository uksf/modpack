#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Records one frozen producer seal during shutdown drain. Success is
        a parsed native receipt for this run, this producer, this segment
        and this hash. An older segment, a wrong identity, a malformed body
        or an empty scan is a failure. The drain report is one result after
        every frozen producer has a receipt or a failure.

    Parameter(s):
        0: Producer id <NUMBER>
        1: Seal status <STRING>
        2: Parsed receipt <HASHMAP>
        3: Dropped count <NUMBER>
        4: Expected hash <STRING>
        5: Expected segment <NUMBER>

    Return Value:
        None

    Example:
        [1, "sealed", "flushed", 0] call uksf_telemetry_fnc_lifecycleSeal
*/
params ["_producerId", "_sealStatus", "_flushState", "_dropped", ["_expectedSha", ""], ["_expectedSeg", 0]];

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
private _producerText = if (_producerId isEqualType "") then {_producerId} else {str _producerId};
private _expectedRun = missionNamespace getVariable [QEGVAR(lifecycle,runId), ""];
private _matched = false;
if (_flushState isEqualType createHashMap && {_sealStatus isEqualTo "sealed"}) then {
    private _status = _flushState getOrDefault ["status", ""];
    private _sha = _flushState getOrDefault ["sha256", ""];
    private _run = _flushState getOrDefault ["run", ""];
    private _producer = _flushState getOrDefault ["producer", ""];
    private _seg = _flushState getOrDefault ["segNo", -1];
    _matched = _status in ["committed", "duplicate"]
        && {_sha isNotEqualTo ""}
        && {_sha isEqualTo _expectedSha}
        && {_run isEqualTo _expectedRun}
        && {_producer isEqualTo _producerText}
        && {_seg isEqualTo _expectedSeg}
        && {_seg > 0};
};

private _fnc_release = {
    if (_role isEqualTo "player" && {_uid isNotEqualTo ""} && {GVAR(readySent) find _uid < 0}) then {
        GVAR(readySent) pushBack _uid;
        [QEGVAR(lifecycle,playerReady), ["telemetry", _uid]] call CBA_fnc_serverEvent;
    };
};

if (_matched) then {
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
