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
    private _deletedHandler = _unit addEventHandler ["Deleted", {params ["_unit"]; [_unit] call FUNC(captureUntrack)}];
    _unit setVariable [QGVAR(captureWatchHandlers), [_localHandler, _deletedHandler]];
    GVAR(captureWatched) pushBack _unit;
};
if (!local _unit || {_unit getVariable [QGVAR(captureTracked), false]}) exitWith {};
_unit setVariable [QGVAR(captureTracked), true];
private _ringIndex = parseNumber (_unit isKindOf "CAManBase" && {isNull objectParent _unit});
private _ring = GVAR(captureRings) select _ringIndex;
private _entries = _ring select 0;
private _due = diag_tickTime;
if (_entries isNotEqualTo []) then {_due = _due max ((_entries select -1) select 1)};
_entries pushBack [_unit, _due, -1, "", -1, []];
private _unitName = if (_unit isKindOf "CAManBase") then {name _unit} else {""};
[14, [netId _unit, typeOf _unit, str side group _unit, str group _unit, _unitName, getPlayerUID _unit]] call FUNC(eventEmit);
private _handlers = [];
if (_unit isKindOf "CAManBase") then {
    _handlers pushBack ["FiredMan", _unit addEventHandler ["FiredMan", {_this call FUNC(eventFired)}]];
    {
        private _event = _x;
        private _handler = _unit addEventHandler [_event, {
            params ["_unit", "_role", "_vehicle"];
            private _kind = [10, 9] select ("GetInMan" isEqualTo _thisEvent);
            [_kind, [netId _unit, netId _vehicle, _role]] call FUNC(eventEmit);
            [{
                params ["_unit"];
                [_unit] call FUNC(captureUntrack);
                [_unit] call FUNC(captureTrack);
            }, [_unit]] call CBA_fnc_execNextFrame;
        }];
        _handlers pushBack [_event, _handler];
    } forEach ["GetInMan", "GetOutMan"];
    _handlers pushBack ["SeatSwitchedMan", _unit addEventHandler ["SeatSwitchedMan", {
        params ["_unit", "_other", "_vehicle"];
        [11, [netId _unit, netId _vehicle, netId _other]] call FUNC(eventEmit);
    }]];
} else {
    _handlers pushBack ["SeatSwitched", _unit addEventHandler ["SeatSwitched", {
        params ["_vehicle", "_unit", "_other"];
        [11, [netId _unit, netId _vehicle, netId _other]] call FUNC(eventEmit);
    }]];
};
_handlers pushBack ["Explosion", _unit addEventHandler ["Explosion", {
    params ["_object", "_damage", "_explosionSource"];
    [3, [netId _explosionSource, netId _object, _damage]] call FUNC(eventEmit);
}]];
_handlers pushBack ["Killed", _unit addEventHandler ["Killed", {
    params ["_unit", "_killer", "_instigator"];
    [4, [netId _unit, netId _killer, netId _instigator]] call FUNC(eventEmit);
}]];
_unit setVariable [QGVAR(captureHandlers), _handlers];
