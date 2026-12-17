#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
ace_medical_statemachine_AIUnconsciousness = true;
ace_medical_treatment_cprSuccessChanceMin = 1;
ace_medical_treatment_cprSuccessChanceMax = 1;
private _treat = {
    params ["_phase", "_offset"];
    private _origin = [14600 + _offset, 16700, 0];
    private _medic = (createGroup [west, true]) createUnit ["B_medic_F", _origin, [], 0, "CAN_COLLIDE"];
    private _patient = (createGroup [west, true]) createUnit ["B_Soldier_F", _origin vectorAdd [2, 0, 0], [], 0, "CAN_COLLIDE"];
    {
        (group _x) setVariable ["acex_headless_blacklist", true, true];
        _x disableAI "ALL";
    } forEach [_medic, _patient];
    private _truck = createVehicle ["B_Truck_01_fuel_F", _origin vectorAdd [0, 20, 0], [], 0, "CAN_COLLIDE"];
    private _car = createVehicle ["C_Offroad_01_F", _origin vectorAdd [12, 20, 0], [], 0, "CAN_COLLIDE"];
    _car setFuel 0.05;
    sleep 3;
    [_patient, 0.3, "LeftArm", "bullet", objNull, [], true] call ace_medical_fnc_addDamageToUnit;
    sleep 1;
    [[_medic, _patient, "leftarm", "BasicBandage", _medic, "ACE_fieldDressing", false]] call ace_medical_treatment_fnc_treatmentSuccess;
    [[_medic, _patient, "leftleg", "Splint", _medic, "ACE_splint", false]] call ace_medical_treatment_fnc_treatmentFailure;
    isNil {
        [_patient, true] call ace_medical_fnc_setUnconscious;
        ["ace_medical_FatalVitals", _patient] call CBA_fnc_localEvent;
    };
    private _arrested = _patient getVariable ["ace_medical_inCardiacArrest", false];
    sleep 1;
    [[_medic, _patient, "body", "CPR", objNull, "", false]] call ace_medical_treatment_fnc_treatmentSuccess;
    private _revived = !(_patient getVariable ["ace_medical_inCardiacArrest", false]);
    private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _origin vectorAdd [8, 20, 0], [], 0, "CAN_COLLIDE"];
    _nozzle setVariable ["ace_refuel_source", _truck, true];
    _nozzle setVariable ["ace_refuel_sink", _car, true];
    _nozzle setVariable ["ace_refuel_isConnected", true, true];
    [_medic, _nozzle] call ace_refuel_fnc_turnOn;
    if ((str ace_refuel_fnc_refuel) find "_connectToPoint" >= 0) then {
        [_medic, _car, _nozzle] call ace_refuel_fnc_refuel;
    } else {
        [_car, _nozzle, false] call ace_refuel_fnc_refuel;
    };
    sleep 5.5;
    private _probe = [_nozzle getVariable ["ace_refuel_isConnected", false], _nozzle getVariable ["ace_refuel_isRefueling", false], alive _nozzle, _truck getVariable ["ace_refuel_fuelCounter", -1], _truck getVariable ["ace_refuel_currentFuelCargo", -1], lcRefuelTicks];
    INFO_1("refuel probe %1",_probe);
    [_medic, _nozzle] call ace_refuel_fnc_turnOff;
    _nozzle setVariable ["ace_refuel_isConnected", false, true];
    sleep 1.5;
    private _capacity = getNumber (configOf _car >> "ace_refuel_fuelCapacity");
    if (_capacity == 0) then {_capacity = getNumber (configOf _car >> "fuelCapacity")};
    private _litres = (fuel _car - 0.05) * _capacity;
    sleep 4;
    private _summary = str [netId _medic, netId _patient, netId _truck, typeOf _truck, netId _car, _litres, _arrested, _revived];
    INFO_2("phase %1 %2",_phase,_summary);
};
lcRefuelTicks = 0;
["ace_refuel_tick", {lcRefuelTicks = lcRefuelTicks + 1}] call CBA_fnc_addEventHandler;
INFO_1("run %1",uksf_telemetry_runId);
["before", 0] call _treat;
{[_x, false] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["during", 60] call _treat;
{[_x, true] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["after", 120] call _treat;
INFO("done");
