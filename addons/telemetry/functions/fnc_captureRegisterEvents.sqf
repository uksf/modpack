#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Register the capture event handlers. Each handler checks locality when it fires, so an owner that gains the entity without a Local event still records the event.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureRegisterEvents
*/
GVAR(captureEventHandlers) = [];
private _fnc_register = {
    params ["_event", "_handler"];
    private _id = [_event, _handler] call CBA_fnc_addEventHandler;
    GVAR(captureEventHandlers) pushBack [_event, _id];
};
["ace_medical_woundReceived", {
    params ["_unit", "_damages", "_shooter", "_damageType"];
    if (!local _unit) exitWith {};
    private _instigator = objNull;
    if (_shooter isEqualTo (_unit getVariable ["ace_medical_lastDamageSource", objNull])) then {
        _instigator = _unit getVariable ["ace_medical_lastInstigator", objNull];
    };
    private _fields = [netId _unit, if (isNull _shooter) then {""} else {netId _shooter}, if (isNull _instigator) then {""} else {netId _instigator}, _damageType];
    {
        _x params ["_damage", "_bodyPart"];
        if (_damage > 0) then {_fields append [_bodyPart, _damage]};
    } forEach _damages;
    if (count _fields > 4) then {[5, _fields] call FUNC(eventEmit)};
}] call _fnc_register;
["ace_vehicle_damage_damageApplied", {
    params ["_unit", "_hitPoint", "_damage", "_currentDamage", "_source", "_instigator"];
    if (!local _unit) exitWith {};
    private _sourceId = if (_source isEqualType objNull) then {netId _source} else {""};
    [6, [netId _unit, _hitPoint, _damage, _currentDamage, _sourceId, netId _instigator]] call FUNC(eventEmit);
}] call _fnc_register;
["ace_unconscious", {
    params ["_unit", "_active"];
    if (local _unit) then {[7, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call _fnc_register;
["ace_cardiacArrest", {
    params ["_unit", "_active"];
    if (local _unit) then {[8, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call _fnc_register;
["ace_coma", {
    params ["_unit", "_active"];
    if (local _unit) then {[15, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call _fnc_register;
["ace_explosives_place", {
    params ["_explosive", "_direction", "_pitch", "_unit"];
    if (local _unit) then {
        [16, [netId _unit, netId _explosive, typeOf _explosive, _direction, _pitch] + getPosASL _explosive] call FUNC(eventEmit);
        [typeOf _explosive, "CfgVehicles"] call FUNC(captureClass);
    };
}] call _fnc_register;
["ace_explosives_defuse", {
    params ["_explosive", "_unit"];
    if (local _unit) then {
        private _class = typeOf _explosive;
        [17, [netId _unit, netId _explosive, _class]] call FUNC(eventEmit);
        [_class, "CfgVehicles"] call FUNC(captureClass);
    };
}] call _fnc_register;
