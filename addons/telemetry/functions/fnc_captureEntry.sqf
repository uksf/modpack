#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample one sampler entry and choose its next ring. Ring 0 holds vehicles at 20 Hz, ring 1 player-controlled men at 5 Hz, ring 2 entries that have not changed for five seconds at 1 Hz, and ring 3 AI men at 2.5 Hz; the first change returns an idle entry to its current active ring.
        Identity, seat and vehicle status are checked once a second while the entry lives.
        A dead entry keeps sampling in its own ring until it rests, when its speed stays under 0.2 m/s for one second, or fifteen seconds after death. It then writes a final pose and is untracked.
        A non-local entry writes kind 13 and is untracked. An entry whose serial no longer matches its unit's capture serial was untracked and leaves the sampler.
        Samples carry the frame's UTC stamp.
        A pose is unchanged when position, direction and velocity each stay within 0.0001 of the last written fields, animation and stance match, and aim stays within one degree. Last written fields of another shape, such as a mounted pose, count as a change. The compare value is the last written fields when unchanged, otherwise the new fields.
        Entry: unit, serial, previous sample time, last written fields, last write time, skipped sample, last change time, identity due, turret entry, rest deadline, still since, unused, man flag, net id, crate or object flag.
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
private _stamp = GVAR(captureFrameStamp);
if (!local _unit) exitWith {
    [_unit, _stamp] call FUNC(captureUntrack);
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
private _man = _entry select 12;
if (_resting && {_now >= _restUntil || {_stillSince >= 0 && {_now - _stillSince >= 1}}}) exitWith {
    if (_man && {!isNull objectParent _unit}) then {
        [_entry, diag_tickTime, _stamp, true] call FUNC(captureMounted);
    } else {
        [0, [_unit, 0, _man, _entry select 13] call FUNC(captureFields), _stamp] call FUNC(eventEmit);
    };
    _unit setVariable [QGVAR(captureSerial), -1];
    GVAR(capturePending) deleteAt (_unit getVariable [QGVAR(captureWatchKey), -1]);
    _unit setVariable [QGVAR(capturePendingQueued), false];
    -1
};
private _mounted = _man && {!isNull objectParent _unit};
if (!_resting && {_now >= _identityDue}) then {
    _entry set [7, _now + 1];
    [_unit, _man, _stamp] call FUNC(captureIdentity);
    if (_mounted) then {[_unit, _stamp] call FUNC(captureSeat)};
    if (!_man && {!("status" in GVAR(disabledAreas))}) then {
        COST_START
        [_unit, _now, _stamp] call FUNC(captureStatus);
        COST_END("status")
    };
};
private _changed = false;
if (_mounted) then {
    _changed = [_entry, _now, _stamp] call FUNC(captureMounted);
} else {
    if ((_entry select 8) isNotEqualTo []) then {_entry set [8, []]};
    private _late = parseNumber (_previous >= 0 && {_now - _previous > 1.5 * _interval});
    private _fields = [_unit, _late, _man, _entry select 13] call FUNC(captureFields);
    private _written = _entry select 3;
    private _poseChanged = _written isEqualType "" || {!(_written isEqualTypeArray _fields)};
    if (!_poseChanged) then {
        private _deltaFirst = (_fields select 1) - (_written select 1);
        private _deltaSecond = (_fields select 2) - (_written select 2);
        private _deltaThird = (_fields select 3) - (_written select 3);
        _poseChanged = _deltaFirst * _deltaFirst + _deltaSecond * _deltaSecond + _deltaThird * _deltaThird >= 0.00000001;
        if (!_poseChanged) then {
            _deltaFirst = (_fields select 4) - (_written select 4);
            _deltaSecond = (_fields select 5) - (_written select 5);
            _deltaThird = (_fields select 6) - (_written select 6);
            _poseChanged = _deltaFirst * _deltaFirst + _deltaSecond * _deltaSecond + _deltaThird * _deltaThird >= 0.00000001;
        };
        if (!_poseChanged && {_man}) then {
            _deltaFirst = (_fields select 7) - (_written select 7);
            _deltaSecond = (_fields select 8) - (_written select 8);
            _deltaThird = (_fields select 9) - (_written select 9);
            _poseChanged = _deltaFirst * _deltaFirst + _deltaSecond * _deltaSecond + _deltaThird * _deltaThird >= 0.00000001 || {(_fields select 10) isNotEqualTo (_written select 10)} || {(_fields select 11) isNotEqualTo (_written select 11)};
            if (!_poseChanged) then {
                private _aimFirst = _fields select 12;
                private _aimSecond = _fields select 13;
                private _aimThird = _fields select 14;
                private _lastAimFirst = _written select 12;
                private _lastAimSecond = _written select 13;
                private _lastAimThird = _written select 14;
                private _aimMagnitude = sqrt (_aimFirst * _aimFirst + _aimSecond * _aimSecond + _aimThird * _aimThird);
                private _lastMagnitude = sqrt (_lastAimFirst * _lastAimFirst + _lastAimSecond * _lastAimSecond + _lastAimThird * _lastAimThird);
                if (_aimMagnitude < 0.001 || {_lastMagnitude < 0.001}) then {
                    _poseChanged = abs (_aimMagnitude - _lastMagnitude) >= 0.001;
                } else {
                    _poseChanged = (_aimFirst * _lastAimFirst + _aimSecond * _lastAimSecond + _aimThird * _lastAimThird) / (_aimMagnitude * _lastMagnitude) < 0.99985;
                };
            };
        };
        if (!_poseChanged && {!_man}) then {
            _deltaFirst = (_fields select 7) - (_written select 7);
            _deltaSecond = (_fields select 8) - (_written select 8);
            _deltaThird = (_fields select 9) - (_written select 9);
            _poseChanged = _deltaFirst * _deltaFirst + _deltaSecond * _deltaSecond + _deltaThird * _deltaThird >= 0.00000001;
            if (!_poseChanged) then {
                _deltaFirst = (_fields select 10) - (_written select 10);
                _deltaSecond = (_fields select 11) - (_written select 11);
                _deltaThird = (_fields select 12) - (_written select 12);
                _poseChanged = _deltaFirst * _deltaFirst + _deltaSecond * _deltaSecond + _deltaThird * _deltaThird >= 0.00000001;
            };
        };
    };
    private _compare = if (_poseChanged) then {_fields} else {_written};
    _changed = [_entry, _fields, _now, _stamp, _compare, 0] call FUNC(captureSample);
};
if (_changed) then {
    _changedAt = _now;
    _entry set [6, _now];
};
if (!_resting && {_now - _changedAt >= 5}) exitWith {2};
if (!_man) exitWith {0};
[3, 1] select isPlayer _unit
