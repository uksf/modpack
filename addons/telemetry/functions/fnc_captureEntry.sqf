#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample one sampler entry and choose its next ring. Ring 0 holds vehicles at 20 Hz, ring 1 men at 5 Hz, ring 2 entries that have not changed for five seconds at 1 Hz; the first change returns an idle entry to its own ring.
        Identity, seat and vehicle status are checked once a second while the entry lives.
        A dead entry keeps sampling in its own ring until it rests, when its speed stays under 0.2 m/s for one second, or fifteen seconds after death. It then writes a final pose and is untracked.
        A non-local entry writes kind 13 and is untracked. An entry whose serial no longer matches its unit's capture serial was untracked and leaves the sampler.
        Samples carry the frame's UTC stamp.
        A pose whose position, direction or velocity vector moved at least 0.00035 since the previous visit differs in its four-decimal compare key, so it is written without building the key; the written fields stand in for the key until a later visit needs it.
        Entry: unit, serial, previous sample time, compare key or written fields, last write time, skipped sample, last change time, identity due, turret entry, rest deadline, still since, previous visit position, direction and velocity.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Time <NUMBER>
        2: Ring interval <NUMBER>
    Return Value:
        Next ring index, -1 when the entry leaves the sampler <NUMBER>
    Example:
        [_entry, diag_tickTime, 0.2] call uksf_telemetry_fnc_captureEntry
*/
params ["_entry", "_now", "_interval"];
_entry params ["_unit", "_serial", "_previous", "", "", "", "_changedAt", "_identityDue", "", "_restUntil", "_stillSince"];
if (isNull _unit || {(_unit getVariable [QGVAR(captureSerial), -1]) isNotEqualTo _serial}) exitWith {-1};
if (!local _unit) exitWith {
    [13, [netId _unit]] call FUNC(eventEmit);
    _unit setVariable [QGVAR(captureSerial), -1];
    -1
};
if (_restUntil < 0 && {!alive _unit}) then {
    _restUntil = _now + 15;
    _entry set [9, _restUntil];
};
private _resting = _restUntil >= 0;
if (_resting) then {
    if ((vectorMagnitude (velocity _unit)) < 0.2) then {
        if (_stillSince < 0) then {
            _stillSince = _now;
            _entry set [10, _now];
        };
    } else {
        _stillSince = -1;
        _entry set [10, -1];
    };
};
private _stamp = GVAR(captureFrameStamp);
if (_resting && {_now >= _restUntil || {_stillSince >= 0 && {_now - _stillSince >= 1}}}) exitWith {
    [_entry, _stamp] call FUNC(captureFinal);
    _unit setVariable [QGVAR(captureSerial), -1];
    -1
};
private _man = _unit isKindOf "CAManBase";
private _mounted = _man && {!isNull objectParent _unit};
if (!_resting && {_now >= _identityDue}) then {
    PROFILE_START(identity)
    _entry set [7, _now + 1];
    [_unit] call FUNC(captureIdentity);
    if (_mounted) then {[_unit] call FUNC(captureSeat)};
    if (!_man) then {[_unit, _now] call FUNC(captureStatus)};
    PROFILE_STOP(identity)
};
private _changed = false;
if (_mounted) then {
    PROFILE_START(mounted)
    _entry set [11, []];
    _changed = [_entry, _now, _stamp] call FUNC(captureMounted);
    PROFILE_STOP(mounted)
} else {
    private _late = parseNumber (_previous >= 0 && {_now - _previous > 1.5 * _interval});
    private _fields = [_unit, _late] call PROFILED(captureFields);
    PROFILE_START(compare)
    private _motion = [_fields select [1, 3], _fields select [4, 3], _fields select [[10, 7] select _man, 3]];
    private _last = _entry select 11;
    private _compare = _fields;
    if (_last isEqualTo [] || {((_motion select 0) vectorDistance (_last select 0)) < 0.00035 && {((_motion select 1) vectorDistance (_last select 1)) < 0.00035} && {((_motion select 2) vectorDistance (_last select 2)) < 0.00035}}) then {
        private _written = _entry select 3;
        if (_written isEqualType []) then {_entry set [3, [_written, _man] call FUNC(captureCompare)]};
        _compare = [_fields, _man] call FUNC(captureCompare);
    };
    _entry set [11, _motion];
    PROFILE_STOP(compare)
    PROFILE_START(sample)
    _changed = [_entry, _fields, _now, _stamp, _compare, 0] call PROFILED(captureSample);
    PROFILE_STOP(sample)
};
if (_changed) then {
    _changedAt = _now;
    _entry set [6, _now];
};
if (!_resting && {_now - _changedAt >= 5}) exitWith {2};
parseNumber _man
