GVAR(captureActive) = false;
GVAR(runId) = "";
GVAR(nextProducer) = 2;
GVAR(admitted) = createHashMap;
GVAR(departed) = [];
GVAR(admitDone) = false;
GVAR(tokenStored) = false;
GVAR(reportedProducers) = createHashMap;
GVAR(alertedProducers) = [];
GVAR(limitWarned) = [];

[QGVAR(admit), {call FUNC(clientAdmit)}] call CBA_fnc_addEventHandler;
[QGVAR(extensionMissing), {call FUNC(alertRaise)}] call CBA_fnc_addEventHandler;
[QGVAR(alertHint), {call FUNC(alertHint)}] call CBA_fnc_addEventHandler;

GVAR(limitCheckAt) = 0;
GVAR(captureRegisterOne) = {
    params ["_event", "_handler"];
    private _id = [_event, _handler] call CBA_fnc_addEventHandler;
    GVAR(captureEventHandlers) pushBack [_event, _id];
};
GVAR(captureRegisterEvents) = {
GVAR(captureEventHandlers) = [];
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
}] call GVAR(captureRegisterOne);
["ace_vehicle_damage_damageApplied", {
    params ["_unit", "_hitPoint", "_damage", "_currentDamage", "_source", "_instigator"];
    if (!local _unit) exitWith {};
    private _sourceId = if (_source isEqualType objNull) then {netId _source} else {""};
    [6, [netId _unit, _hitPoint, _damage, _currentDamage, _sourceId, netId _instigator]] call FUNC(eventEmit);
}] call GVAR(captureRegisterOne);
["ace_unconscious", {
    params ["_unit", "_active"];
    if (local _unit) then {[7, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call GVAR(captureRegisterOne);
["ace_cardiacArrest", {
    params ["_unit", "_active"];
    if (local _unit) then {[8, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call GVAR(captureRegisterOne);
["ace_coma", {
    params ["_unit", "_active"];
    if (local _unit) then {[15, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call GVAR(captureRegisterOne);
["ace_explosives_place", {
    params ["_explosive", "_direction", "_pitch", "_unit"];
    if (local _unit) then {
        [16, [netId _unit, netId _explosive, typeOf _explosive, _direction, _pitch] + getPosASL _explosive] call FUNC(eventEmit);
        [typeOf _explosive, "CfgVehicles"] call FUNC(captureClass);
    };
}] call GVAR(captureRegisterOne);
["ace_explosives_defuse", {
    params ["_explosive", "_unit"];
    if (local _unit) then {
        private _class = typeOf _explosive;
        [17, [netId _unit, netId _explosive, _class]] call FUNC(eventEmit);
        [_class, "CfgVehicles"] call FUNC(captureClass);
    };
}] call GVAR(captureRegisterOne);
};
