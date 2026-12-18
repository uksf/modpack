#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Register the capture event handlers. Each handler checks locality when it fires, so an owner that gains the entity without a Local event still records the event.
    Parameter(s):
        0: Event group, defaults to core <STRING> (Optional)
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureRegisterEvents
*/
params [["_area", "core"]];
private _handlers = [];
if (_area == "core") then {GVAR(captureEventHandlers) = _handlers} else {GVAR(optionalHandlers) set [_area, _handlers]};
private _fnc_register = {
    params ["_event", "_handler"];
    private _id = [_event, _handler] call CBA_fnc_addEventHandler;
    _handlers pushBack [_event, _id];
};
if (_area == "core") exitWith {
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
};
if (_area == "medical") exitWith {
["ace_unconscious", {
    COST_START
    params ["_unit", "_active"];
    if (local _unit) then {[7, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
    COST_END("medical")
}] call _fnc_register;
["ace_cardiacArrest", {
    COST_START
    params ["_unit", "_active"];
    if (local _unit) then {[8, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
    COST_END("medical")
}] call _fnc_register;
["ace_coma", {
    COST_START
    params ["_unit", "_active"];
    if (local _unit) then {[15, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
    COST_END("medical")
}] call _fnc_register;
["ace_treatmentSucceded", {[_this, 1] call FUNC(captureTreatment)}] call _fnc_register;
["ace_treatmentFailed", {[_this, 0] call FUNC(captureTreatment)}] call _fnc_register;
["ace_medical_treatment_cprLocal", {
    COST_START
    params ["_medic", "_patient"];
    [45, [netId _medic, netId _patient, parseNumber !(_patient getVariable ["ace_medical_inCardiacArrest", false])]] call FUNC(eventEmit);
    COST_END("medical")
}] call _fnc_register;
};
if (_area == "logistics") exitWith {
["ace_refuel_started", {
    COST_START
    private _nozzle = _this select 2;
    private _sink = _this select 1;
    _nozzle setVariable [QGVAR(refuelUser), _this select 3];
    if (!isNull _nozzle && {!isNull _sink}) then {
        GVAR(refuelNozzles) pushBackUnique _nozzle;
        private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
        if (!isNil "_cargo") then {
            _sink setVariable [QGVAR(refuelCounted), _cargo];
            GVAR(refuelSinks) pushBackUnique _sink;
        };
        _nozzle setVariable [QGVAR(refuelLevel), [_sink, _nozzle getVariable ["ace_refuel_tempFuel", fuel _sink]]];
    };
    COST_END("logistics")
}] call _fnc_register;
["ace_refuel_refuel", {
    COST_START
    private _sink = _this select 0;
    private _nozzle = _this select 1;
    if (!isNull _nozzle && {!isNull _sink}) then {
        GVAR(refuelNozzles) pushBackUnique _nozzle;
        private _cargo = _sink getVariable ["ace_refuel_currentFuelCargo", nil];
        if (!isNil "_cargo") then {
            _sink setVariable [QGVAR(refuelCounted), _cargo];
            GVAR(refuelSinks) pushBackUnique _sink;
        };
        _nozzle setVariable [QGVAR(refuelLevel), [_sink, _nozzle getVariable ["ace_refuel_tempFuel", fuel _sink]]];
    };
    COST_END("logistics")
}] call _fnc_register;
["ace_refuel_tick", {call FUNC(captureRefuel)}] call _fnc_register;
};
["ace_explosives_place", {
    COST_START
    params ["_explosive", "_direction", "_pitch", "_unit"];
    if (local _unit) then {
        [16, [netId _unit, netId _explosive, typeOf _explosive, _direction, _pitch] + getPosASL _explosive] call FUNC(eventEmit);
        [typeOf _explosive, "CfgVehicles"] call FUNC(captureClass);
    };
    COST_END("explosives")
}] call _fnc_register;
["ace_explosives_defuse", {
    COST_START
    params ["_explosive", "_unit"];
    if (local _unit) then {
        private _class = typeOf _explosive;
        [17, [netId _unit, netId _explosive, _class]] call FUNC(eventEmit);
        [_class, "CfgVehicles"] call FUNC(captureClass);
    };
    COST_END("explosives")
}] call _fnc_register;
