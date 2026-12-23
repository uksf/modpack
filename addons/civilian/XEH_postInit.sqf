#include "script_component.hpp"

if (!GVAR(enableGestures)) exitWith {};

[QGVAR(horn), {call FUNC(horn)}] call CBA_fnc_addEventHandler;

[QGVAR(addVehicleInteractions), {call FUNC(addVehicleInteractions)}] call CBA_fnc_addEventHandler;
[QGVAR(removeVehicleInteractions), {
    params ["_vehicle"];

    [_vehicle, 0, ["ACE_MainActions", QGVAR(vehicle_ignoreCommands)]] call ace_interact_menu_fnc_removeActionFromObject;
    [_vehicle, 0, ["ACE_MainActions", QGVAR(vehicle_followCommands)]] call ace_interact_menu_fnc_removeActionFromObject;
    [_vehicle, 0, ["ACE_MainActions", QGVAR(vehicle_getOut)]] call ace_interact_menu_fnc_removeActionFromObject;
    [driver _vehicle, 0, ["ACE_MainActions", QGVAR(vehicle_getIn)]] call ace_interact_menu_fnc_removeActionFromObject;
}] call CBA_fnc_addEventHandler;

[QGVAR(addUnitInteractions), {call FUNC(addUnitInteractions)}] call CBA_fnc_addEventHandler;
[QGVAR(removeUnitInteractions), {
    params ["_civilian"];

    [_civilian, 0, ["ACE_MainActions", QGVAR(unit_ignoreCommands)]] call ace_interact_menu_fnc_removeActionFromObject;
    [_civilian, 0, ["ACE_MainActions", QGVAR(unit_followCommands)]] call ace_interact_menu_fnc_removeActionFromObject;
}] call CBA_fnc_addEventHandler;

[QGVAR(startVehicleStatemachine), {call FUNC(startVehicleStatemachine)}] call CBA_fnc_addEventHandler;
[QGVAR(startUnitStatemachine), {call FUNC(startUnitStatemachine)}] call CBA_fnc_addEventHandler;
[QGVAR(stopUnitStatemachine), {call FUNC(stopUnitStatemachine)}] call CBA_fnc_addEventHandler;

if (hasInterface) then {
    ["ace_common_playActionNow", {call FUNC(handleGesture)}] call CBA_fnc_addEventHandler;
};
