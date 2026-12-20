#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Watch an entity on every machine and enrol it in the local sampler while it is local.
        Shot, death and seat handlers are attached when the entity is first watched and check locality when they fire, so an owner that gains the entity without a Local event still records its first shot, death or seat change.
        Crates, caches and physics objects are watched only while the objects area is on.
        A remote entity waits on the adoption ring; a local one is enrolled at once.
        Enrolment writes the entity's identity and seat before any other row, then adds a living entity to its ring under a new capture serial. Enrolling a man writes its loadout snapshot. A claimed enrolment writes kind 12 first, so another producer's earlier rows for the entity end there. A building reaches these branches only through captureOwn from the Local handler, and it is not sampled. A death row carries the killer, the instigator, the ACE last instigator and the ACE last damage source at that moment.
    Parameter(s):
        0: Entity <OBJECT>
        1: Claim the entity <BOOL> (Optional, default false)
        2: UTC stamp for the claim, identity and seat rows, empty for a fresh stamp <ARRAY> (Optional, default [])
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureTrack
*/
params ["_unit", ["_claim", false], ["_stamp", []]];
if (isNull _unit) exitWith {};
private _man = _unit isKindOf "CAManBase";
private _building = _unit isKindOf "Building";
if !(_man || _building || {_unit isKindOf "LandVehicle"} || {_unit isKindOf "Air"} || {_unit isKindOf "Ship"} || {!("objects" in GVAR(disabledAreas)) && {IS_CAPTURE_OBJECT(_unit)}}) exitWith {};
if (_building && {!_claim}) exitWith {};
if !(_unit getVariable [QGVAR(captureWatched), false]) then {
    _unit setVariable [QGVAR(captureWatched), true];
    GVAR(captureWatchNext) = GVAR(captureWatchNext) + 1;
    private _watchKey = GVAR(captureWatchNext);
    _unit setVariable [QGVAR(captureWatchKey), _watchKey];
    GVAR(captureWatched) set [_watchKey, _unit];
    if (!local _unit) then {[_unit] call FUNC(capturePend)};
    private _handlers = [
        ["Local", _unit addEventHandler ["Local", {
            params ["_unit", "_isLocal"];
            if (_isLocal) then {
                if (alive _unit) then {[_unit] call FUNC(captureOwn)};
            } else {
                [_unit] call FUNC(captureUntrack);
            };
        }]],
        ["Deleted", _unit addEventHandler ["Deleted", {
            params ["_unit"];
            if (local _unit) then {[29, [netId _unit]] call FUNC(eventEmit)};
            private _watchKey = _unit getVariable [QGVAR(captureWatchKey), -1];
            GVAR(captureWatched) deleteAt _watchKey;
            GVAR(capturePending) deleteAt _watchKey;
        }]],
        ["Killed", _unit addEventHandler ["Killed", {
            params ["_unit", "_killer", "_instigator"];
            if ([_unit] call FUNC(captureOwn)) then {
                private _aceInstigator = _unit getVariable ["ace_medical_lastInstigator", objNull];
                private _aceSource = _unit getVariable ["ace_medical_lastDamageSource", objNull];
                [4, [netId _unit, netId _killer, netId _instigator, ["", netId _aceInstigator] select (!isNull _aceInstigator), ["", netId _aceSource] select (!isNull _aceSource)]] call FUNC(eventEmit);
            };
        }]]
    ];
    if (_man) then {
        _handlers pushBack ["FiredMan", _unit addEventHandler ["FiredMan", {
            if ([_this select 0] call FUNC(captureOwn)) then {_this call FUNC(eventFired)};
        }]];
        _handlers pushBack ["GetInMan", _unit addEventHandler ["GetInMan", {
            params ["_unit"];
            if ([_unit] call FUNC(captureOwn)) then {[_unit] call FUNC(captureSeat)};
        }]];
        _handlers pushBack ["SeatSwitchedMan", _unit addEventHandler ["SeatSwitchedMan", {
            params ["_unit", "_other"];
            {
                if (!isNull _x && {[_x] call FUNC(captureOwn)}) then {[_x] call FUNC(captureSeat)};
            } forEach [_unit, _other];
        }]];
        _handlers pushBack ["GetOutMan", _unit addEventHandler ["GetOutMan", {
            params ["_unit"];
            if ([_unit] call FUNC(captureOwn)) then {
                [10, [netId _unit]] call FUNC(eventEmit);
                _unit setVariable [QGVAR(seat), []];
            };
        }]];
    };
    _unit setVariable [QGVAR(captureWatchHandlers), _handlers];
};
if (!local _unit || {(_unit getVariable [QGVAR(captureSerial), -1]) >= 0}) exitWith {};
if (_claim) then {[12, [netId _unit], _stamp] call FUNC(eventEmit)};
[_unit, _man, _stamp] call FUNC(captureIdentity);
if (_man) then {[_unit, _stamp] call FUNC(captureSeat)};
if (!alive _unit || {_building}) exitWith {};
GVAR(captureSerialLast) = (missionNamespace getVariable [QGVAR(captureSerialLast), 0]) + 1;
_unit setVariable [QGVAR(captureSerial), GVAR(captureSerialLast)];
GVAR(capturePending) deleteAt (_unit getVariable [QGVAR(captureWatchKey), -1]);
private _now = diag_tickTime;
private _ring = if (!_man) then {0} else {[3, 1] select isPlayer _unit};
((GVAR(captureRings) select _ring) select 0) pushBack [_unit, GVAR(captureSerialLast), -1, "", -1, [], _now, _now + 1, [], -1, -1, [], _man, netId _unit, !_man && {IS_CAPTURE_OBJECT(_unit)}];
if (_man) then {[_unit, [], _stamp] call FUNC(captureLoadout)};
