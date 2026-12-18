#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {
    if (hasInterface) then {
        ["lcmed_refuelStart", {
            params ["_nozzle"];
            if (isNull _nozzle || {isNull player}) exitWith {};
            [player, _nozzle] call ace_refuel_fnc_turnOn;
        }] call CBA_fnc_addEventHandler;
    };
};
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _player = objNull;
private _playerDeadline = diag_tickTime + 120;
waitUntil {
    sleep 0.5;
    _player = (allPlayers select {isPlayer _x && {!(_x isKindOf "HeadlessClient_F")} && {alive _x}}) param [0, objNull];
    !isNull _player || {diag_tickTime >= _playerDeadline}
};
private _fnc_startNozzle = {
    params ["_nozzle", "_unit"];
    if (isNull _unit || {isNull _nozzle}) exitWith {};
    private _deadline = diag_tickTime + 8;
    waitUntil {
        ["lcmed_refuelStart", [_nozzle], _unit] call CBA_fnc_targetEvent;
        sleep 0.25;
        ((_nozzle getVariable ["uksf_telemetry_refuelUser", objNull]) isEqualTo _unit && {_nozzle getVariable ["ace_refuel_isRefueling", false]}) || {diag_tickTime >= _deadline}
    };
    if ((_nozzle getVariable ["uksf_telemetry_refuelUser", objNull]) isNotEqualTo _unit) then {
        INFO_1("refuel start missed %1",netId _unit);
    };
};
ace_medical_statemachine_AIUnconsciousness = true;
ace_medical_treatment_cprSuccessChanceMin = 1;
ace_medical_treatment_cprSuccessChanceMax = 1;
private _treat = {
    params ["_phase", "_offset", ["_mode", "partial"]];
    private _origin = [14600 + _offset, 16700, 0];
    private _medic = (createGroup [west, true]) createUnit ["B_medic_F", _origin, [], 0, "CAN_COLLIDE"];
    private _patient = (createGroup [west, true]) createUnit ["B_Soldier_F", _origin vectorAdd [2, 0, 0], [], 0, "CAN_COLLIDE"];
    {
        (group _x) setVariable ["acex_headless_blacklist", true, true];
        _x disableAI "ALL";
    } forEach [_medic, _patient];
    private _truck = createVehicle ["B_Truck_01_fuel_F", _origin vectorAdd [0, 20, 0], [], 0, "CAN_COLLIDE"];
    private _car = createVehicle ["C_Offroad_01_F", _origin vectorAdd [12, 20, 0], [], 0, "CAN_COLLIDE"];
    private _startFuel = [0.05, 0.8] select (_mode == "full");
    _car setFuel _startFuel;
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
    if (_mode == "failed") then {
        ace_medical_treatment_cprSuccessChanceMin = 0;
        ace_medical_treatment_cprSuccessChanceMax = 0;
    };
    [[_medic, _patient, "body", "CPR", objNull, "", false]] call ace_medical_treatment_fnc_treatmentSuccess;
    private _revived = !(_patient getVariable ["ace_medical_inCardiacArrest", false]);
    if (_mode == "failed") then {
        ace_medical_treatment_cprSuccessChanceMin = 1;
        ace_medical_treatment_cprSuccessChanceMax = 1;
    };
    private _litres = 0;
    private _filled = true;
    if (_mode != "failed") then {
        private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _origin vectorAdd [8, 20, 0], [], 0, "CAN_COLLIDE"];
        _nozzle setVariable ["ace_refuel_source", _truck, true];
        _nozzle setVariable ["ace_refuel_sink", _car, true];
        _nozzle setVariable ["ace_refuel_isConnected", true, true];
        [_nozzle, _player] call _fnc_startNozzle;
        if ((str ace_refuel_fnc_refuel) find "_connectToPoint" >= 0) then {
            [_player, _car, _nozzle] call ace_refuel_fnc_refuel;
        } else {
            [_car, _nozzle, false] call ace_refuel_fnc_refuel;
        };
        if (_mode == "full") then {
            private _deadline = diag_tickTime + 30;
            waitUntil {sleep 0.25; fuel _car >= 0.99 || {diag_tickTime >= _deadline}};
            _filled = fuel _car >= 0.99;
        } else {
            sleep 5.5;
        };
        [_player, _nozzle] call ace_refuel_fnc_turnOff;
        _nozzle setVariable ["ace_refuel_isConnected", false, true];
        sleep 2;
        private _capacity = getNumber (configOf _car >> "ace_refuel_fuelCapacity");
        if (_capacity == 0) then {_capacity = getNumber (configOf _car >> "fuelCapacity")};
        _litres = (fuel _car - _startFuel) * _capacity;
    };
    sleep 2;
    private _summary = str [netId _medic, netId _patient, netId _truck, typeOf _truck, netId _car, _litres, _arrested, _revived, _filled, netId _player];
    INFO_2("phase %1 %2",_phase,_summary);
};
INFO_1("run %1",uksf_telemetry_runId);
["before", 0, "partial"] call _treat;
["full", 300, "full"] call _treat;
["failed", 360, "failed"] call _treat;
{[_x, false] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["during", 60, "partial"] call _treat;
{[_x, true] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["after", 120, "partial"] call _treat;
call compile preprocessFileLineNumbers "capturerefuelcases.sqf";
INFO("done");
