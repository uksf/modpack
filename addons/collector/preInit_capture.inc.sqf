GVAR(captureActive) = false;
["ace_medical_woundReceived", {
    params ["_unit", "_damages", "_instigator", "_ammo"];
    if (!local _unit) exitWith {};
    {
        _x params ["_damage", "_bodyPart"];
        [5, [netId _unit, netId _instigator, _ammo, _bodyPart, _damage]] call FUNC(eventEmit);
    } forEach _damages;
}] call CBA_fnc_addEventHandler;
["ace_vehicle_damage_damageApplied", {
    params ["_unit", "_hitPoint", "_damage", "_currentDamage", "_source", "_instigator"];
    if (!local _unit) exitWith {};
    [6, [netId _unit, _hitPoint, _damage, _currentDamage, netId _source, netId _instigator]] call FUNC(eventEmit);
}] call CBA_fnc_addEventHandler;
["ace_unconscious", {
    params ["_unit", "_active"];
    if (local _unit) then {[7, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call CBA_fnc_addEventHandler;
["ace_cardiacArrest", {
    params ["_unit", "_active"];
    if (local _unit) then {[8, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call CBA_fnc_addEventHandler;
["ace_coma", {
    params ["_unit", "_active"];
    if (local _unit) then {[15, [netId _unit, [0, 1] select _active]] call FUNC(eventEmit)};
}] call CBA_fnc_addEventHandler;
["ace_explosives_place", {
    params ["_explosive", "_direction", "_pitch", "_unit"];
    if (local _unit) then {[16, [netId _unit, netId _explosive, typeOf _explosive, _direction, _pitch]] call FUNC(eventEmit)};
}] call CBA_fnc_addEventHandler;
["ace_explosives_defuse", {
    params ["_explosive", "_unit"];
    if (local _unit) then {[17, [netId _unit, netId _explosive, typeOf _explosive]] call FUNC(eventEmit)};
}] call CBA_fnc_addEventHandler;
