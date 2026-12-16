#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Visit one pending entry. A null, dead or already enrolled entity leaves the pending set. A local living entity is enrolled with the sampler frame stamp and leaves. Any other entity stays on the 1 s ring. A dead object does not become alive again; respawn makes a new object.
    Parameter(s):
        0: Pending entry <ARRAY>
        1: Time <NUMBER>
        2: Ring interval <NUMBER>
    Return Value:
        4 to stay on the pending ring, -1 to leave it <NUMBER>
    Example:
        [_entry, diag_tickTime, 1] call uksf_telemetry_fnc_captureAdopt
*/
params ["_entry"];
private _unit = _entry select 0;
if (isNull _unit) exitWith {-1};
private _watchKey = _unit getVariable [QGVAR(captureWatchKey), -1];
private _pending = (GVAR(capturePending) getOrDefault [_watchKey, objNull]) isEqualTo _unit;
private _enrolled = (_unit getVariable [QGVAR(captureSerial), -1]) >= 0;
if (!_pending || {!alive _unit} || {_enrolled}) exitWith {
    if (_pending) then {GVAR(capturePending) deleteAt _watchKey};
    _unit setVariable [QGVAR(capturePendingQueued), false];
    -1
};
if (local _unit) exitWith {
    [_unit, GVAR(captureFrameStamp)] call FUNC(captureOwn);
    _unit setVariable [QGVAR(capturePendingQueued), false];
    -1
};
4
