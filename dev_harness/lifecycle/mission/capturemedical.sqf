#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {
    if (hasInterface) then {
        ["lcmed_refuel", {
            params ["_action", "_nozzle", "_sink", "_source", "_point"];
            if (isNull player || {isNull _nozzle}) exitWith {};
            if (_action == "start") then {
                if (isNull _sink || {isNull _source}) exitWith {};
                _nozzle setVariable ["ace_refuel_source", _source, true];
                _nozzle setVariable ["ace_refuel_sink", _sink, true];
                _nozzle setVariable ["ace_refuel_isConnected", true, true];
                _sink setVariable ["ace_refuel_nozzle", _nozzle, true];
                detach _nozzle;
                _nozzle attachTo [_sink, _point];
                [player, _sink, _nozzle, _point] call ace_refuel_fnc_refuel;
                [player, _nozzle] call ace_refuel_fnc_turnOn;
            };
            if (_action == "stop") then {
                [player, _nozzle] call ace_refuel_fnc_turnOff;
                _nozzle setVariable ["ace_refuel_isConnected", false, true];
            };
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
private _producer = -1;
private _producerDeadline = diag_tickTime + 30;
waitUntil {
    sleep 0.2;
    {
        _x params ["_owner", "_id"];
        if (_owner isEqualTo (owner _player)) exitWith {_producer = _id};
    } forEach (call uksf_telemetry_fnc_captureMembers);
    _producer >= 2 || {diag_tickTime >= _producerDeadline}
};
INFO_1("client %1",_producer);
private _fnc_send = {
    params ["_action", "_nozzle", "_sink", "_source"];
    ["lcmed_refuel", [_action, _nozzle, _sink, _source, [0, 0, 0]], _player] call CBA_fnc_targetEvent;
};
private _fnc_litres = {
    params ["_vehicle", "_before", "_after"];
    private _capacity = getNumber (configOf _vehicle >> "ace_refuel_fuelCapacity");
    if (_capacity == 0) then {_capacity = getNumber (configOf _vehicle >> "fuelCapacity")};
    (_after - _before) * _capacity
};
private _fnc_tick = {
    params ["_vehicle"];
    private _flow = getNumber (configOf _vehicle >> "ace_refuel_flowRate");
    if (_flow == 0) then {ace_refuel_rate} else {_flow * ace_refuel_rate}
};
private _fnc_rig = {
    params ["_position", "_fuel", ["_sinkClass", "C_Offroad_01_F"]];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position, [], 0, "CAN_COLLIDE"];
    private _sink = createVehicle [_sinkClass, _position vectorAdd [4, 0, 0], [], 0, "CAN_COLLIDE"];
    private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _position vectorAdd [2, 0, 0], [], 0, "CAN_COLLIDE"];
    _sink setFuel _fuel;
    _nozzle setVariable ["ace_refuel_source", _source, true];
    [_source, _sink, _nozzle]
};
private _fnc_global = {
    params ["_enabled"];
    ["uksf_telemetry_enabled", _enabled, 0, "server", true] call CBA_settings_fnc_set;
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.05;
        (uksf_telemetry_capturePaused isNotEqualTo _enabled) || {diag_tickTime > _end}
    };
    sleep 1;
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
    private _startFuel = [0.2, 0.8] select (_mode == "full");
    ([_origin vectorAdd [0, 8, 0], _startFuel] call _fnc_rig) params ["_truck", "_car", "_nozzle"];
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
    private _tick = [_car] call _fnc_tick;
    if (_mode != "failed") then {
        ["start", _nozzle, _car, _truck] call _fnc_send;
        if (_mode == "full") then {
            private _deadline = diag_tickTime + 30;
            waitUntil {sleep 0.25; fuel _car >= 0.99 || {diag_tickTime >= _deadline}};
            _filled = fuel _car >= 0.99;
        } else {
            private _moved = diag_tickTime + 8;
            waitUntil {sleep 0.25; fuel _car > _startFuel + 0.02 || {diag_tickTime >= _moved}};
            if (fuel _car <= _startFuel + 0.02) then {INFO_1("refuel start missed %1",netId _player)};
            sleep 2;
        };
        ["stop", _nozzle, _car, _truck] call _fnc_send;
        sleep 2;
        _litres = [_car, _startFuel, fuel _car] call _fnc_litres;
    };
    sleep 2;
    private _summary = str [netId _medic, netId _patient, netId _truck, typeOf _truck, netId _car, _litres, _arrested, _revived, _filled, netId _player, _tick];
    INFO_2("phase %1 %2",_phase,_summary);
};
private _fnc_spanOpen = {
    params ["_position"];
    ([_position, 0.1, "B_Truck_01_transport_F"] call _fnc_rig) params ["_source", "_sink", "_nozzle"];
    private _startFuel = fuel _sink;
    ["start", _nozzle, _sink, _source] call _fnc_send;
    private _moved = diag_tickTime + 8;
    waitUntil {sleep 0.25; fuel _sink > _startFuel + 0.01 || {diag_tickTime >= _moved}};
    sleep 2;
    [_source, _sink, _nozzle, _startFuel, fuel _sink]
};
private _fnc_spanClose = {
    params ["_name", "_source", "_sink", "_nozzle", "_startFuel", "_preFuel", "_midFuel", "_area"];
    sleep 2;
    ["stop", _nozzle, _sink, _source] call _fnc_send;
    sleep 2;
    private _endFuel = fuel _sink;
    private _summary = str [
        netId _source, typeOf _source, netId _sink, netId _player,
        [_sink, _startFuel, _preFuel] call _fnc_litres,
        [_sink, _midFuel, _endFuel] call _fnc_litres,
        [_sink, _preFuel, _midFuel] call _fnc_litres,
        _area,
        [_sink] call _fnc_tick
    ];
    INFO_2("case %1 %2",_name,_summary);
};
INFO_1("run %1",uksf_telemetry_runId);
["before", 0, "partial"] call _treat;
["full", 300, "full"] call _treat;
["failed", 360, "failed"] call _treat;
([ [15200, 16800, 0] ] call _fnc_spanOpen) params ["_spanSource", "_spanSink", "_spanNozzle", "_spanStart", "_spanPre"];
{[_x, false] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["during", 60, "partial"] call _treat;
private _spanMid = fuel _spanSink;
{[_x, true] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
["client-logistics", _spanSource, _spanSink, _spanNozzle, _spanStart, _spanPre, _spanMid, "logistics"] call _fnc_spanClose;
["after", 120, "partial"] call _treat;
call compile preprocessFileLineNumbers "capturerefuelcases.sqf";
([ [15200, 16880, 0] ] call _fnc_spanOpen) params ["_pauseSource", "_pauseSink", "_pauseNozzle", "_pauseStart", "_pausePre"];
[false] call _fnc_global;
sleep 2.5;
private _pauseMid = fuel _pauseSink;
[true] call _fnc_global;
["client-pause", _pauseSource, _pauseSink, _pauseNozzle, _pauseStart, _pausePre, _pauseMid, "all"] call _fnc_spanClose;
sleep 3;
INFO("done");
