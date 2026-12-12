#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Watch an entity for locality and add owned entities to the sampler.
    Parameter(s):
        0: Entity <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureTrack
*/
params ["_unit"];
if (isNull _unit || {!(_unit isKindOf "CAManBase" || {_unit isKindOf "LandVehicle"} || {_unit isKindOf "Air"} || {_unit isKindOf "Ship"})}) exitWith {};
if !(_unit getVariable [QGVAR(captureWatched), false]) then {
    _unit setVariable [QGVAR(captureWatched), true];
    private _localHandler = _unit addEventHandler ["Local", {
        params ["_unit", "_isLocal"];
        if (_isLocal) then {
            [12, [netId _unit]] call FUNC(eventEmit);
            [_unit] call FUNC(captureTrack);
        } else {
            [13, [netId _unit]] call FUNC(eventEmit);
            [_unit] call FUNC(captureUntrack);
        };
    }];
    private _deletedHandler = _unit addEventHandler ["Deleted", {
        params ["_unit"];
        if (local _unit || {owner _unit isEqualTo clientOwner}) then {
            [29, [netId _unit]] call FUNC(eventEmit);
        };
        [_unit] call FUNC(captureUntrack);
    }];
    _unit setVariable [QGVAR(captureWatchHandlers), [_localHandler, _deletedHandler]];
    GVAR(captureWatched) pushBack _unit;
};
if (!local _unit || {_unit getVariable [QGVAR(captureTracked), false]}) exitWith {};
_unit setVariable [QGVAR(captureTracked), true];
private _ringIndex = 0;
if (_unit isKindOf "CAManBase") then {
    _ringIndex = [2, 1] select (isNull objectParent _unit);
};
private _entries = (GVAR(captureRings) select _ringIndex) select 0;
private _due = diag_tickTime;
if (_entries isNotEqualTo []) then {_due = _due max ((_entries select -1) select 1)};
_entries pushBack [_unit, _due, -1, "", -1, []];
[_unit] call FUNC(captureIdentity);
if (_unit isKindOf "CAManBase" && {!isNull objectParent _unit}) then {[_unit] call FUNC(captureSeat)};
private _handlers = [];
if (_unit isKindOf "CAManBase") then {
    _handlers pushBack ["FiredMan", _unit addEventHandler ["FiredMan", {_this call FUNC(eventFired)}]];
    _handlers pushBack ["GetInMan", _unit addEventHandler ["GetInMan", {
        params ["_unit", "_role", "_vehicle", "_turret"];
        if (_role isEqualTo "driver") then {_turret = [-1]};
        if (_role isEqualTo "gunner" || {_role isEqualTo "commander"}) then {_role = "turret"};
        private _seat = [netId _vehicle, _role, _turret];
        _unit setVariable [QGVAR(seat), _seat];
        [9, [netId _unit, netId _vehicle, _role, _turret]] call FUNC(eventEmit);
        [_unit] call FUNC(captureMove);
    }]];
    _handlers pushBack ["GetOutMan", _unit addEventHandler ["GetOutMan", {
        params ["_unit"];
        [10, [netId _unit]] call FUNC(eventEmit);
        _unit setVariable [QGVAR(seat), []];
        [_unit] call FUNC(captureMove);
    }]];
};
_handlers pushBack ["Killed", _unit addEventHandler ["Killed", {
    params ["_unit", "_killer", "_instigator"];
    if (!local _unit) exitWith {};
    [4, [netId _unit, netId _killer, netId _instigator]] call FUNC(eventEmit);
    [_unit] call FUNC(captureFinal);
    [_unit] call FUNC(captureUntrack);
}]];
_unit setVariable [QGVAR(captureHandlers), _handlers];
