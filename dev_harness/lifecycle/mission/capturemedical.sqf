#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {
    if (hasInterface) then {call compile preprocessFileLineNumbers "capturemedicalclient.sqf"};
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
["lcmed_fuel", {missionNamespace setVariable ["lcmed_fuel", _this]}] call CBA_fnc_addEventHandler;
["lcmed_edge", {missionNamespace setVariable ["lcmed_edge", _this]}] call CBA_fnc_addEventHandler;
private _fnc_send = {
    params ["_action", "_nozzle", "_sink", "_source", ["_fuel", -1], ["_step", ""], ["_state", ""]];
    ["lcmed_refuel", [_action, _nozzle, _sink, _source, [0, 0, 0], _fuel, _step, _state], _player] call CBA_fnc_targetEvent;
};
#include "capturemedicalmark.sqf"
private _fnc_clientFuel = {
    params ["_sink"];
    private _id = netId _sink;
    missionNamespace setVariable ["lcmed_fuel", []];
    ["sample", objNull, _sink, objNull] call _fnc_send;
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.1;
        private _sample = missionNamespace getVariable ["lcmed_fuel", []];
        (_sample param [0, ""]) isEqualTo _id || {diag_tickTime >= _end}
    };
    (missionNamespace getVariable ["lcmed_fuel", []]) param [1, -1]
};
private _fnc_edge = {
    params ["_sink", "_edge"];
    private _id = netId _sink;
    private _end = diag_tickTime + 8;
    private _seen = false;
    private _ratio = -1;
    waitUntil {
        sleep 0.05;
        private _report = missionNamespace getVariable ["lcmed_edge", []];
        if ((_report param [0, ""]) isEqualTo _id && {(_report param [2, ""]) isEqualTo _edge}) then {
            _seen = true;
            _ratio = _report param [1, -1];
        };
        _seen || {diag_tickTime >= _end}
    };
    _ratio
};
private _fnc_arm = {
    params ["_sink", "_nozzle"];
    missionNamespace setVariable ["lcmed_edge", []];
    ["arm", _nozzle, _sink, objNull] call _fnc_send;
    [_sink, "arm"] call _fnc_edge;
};
private _fnc_trackedFuel = {
    params ["_sink", "_nozzle"];
    missionNamespace setVariable ["lcmed_fuel", []];
    ["ratio", _nozzle, _sink, objNull] call _fnc_send;
    private _id = netId _sink;
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.1;
        private _sample = missionNamespace getVariable ["lcmed_fuel", []];
        (_sample param [0, ""]) isEqualTo _id || {diag_tickTime >= _end}
    };
    (missionNamespace getVariable ["lcmed_fuel", []]) param [1, -1]
};
private _fnc_give = {
    private _objects = _this;
    private _owner = owner _player;
    {if (owner _x != _owner) then {_x setOwner _owner}} forEach _objects;
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.1;
        ({owner _x == _owner} count _objects) == count _objects || {diag_tickTime >= _end}
    };
};
private _fnc_reportedFuel = {
    params ["_sink", "_wanted"];
    private _id = netId _sink;
    private _end = diag_tickTime + 8;
    private _seen = -1;
    waitUntil {
        sleep 0.1;
        private _sample = missionNamespace getVariable ["lcmed_fuel", []];
        if ((_sample param [0, ""]) isEqualTo _id) then {_seen = _sample param [1, -1]};
        (_seen >= 0 && {abs (_seen - _wanted) < 0.05}) || {diag_tickTime >= _end}
    };
    _seen
};
private _fnc_waitFuel = {
    params ["_sink", "_wanted"];
    private _end = diag_tickTime + 8;
    private _seen = -1;
    waitUntil {
        sleep 0.2;
        _seen = [_sink] call _fnc_clientFuel;
        (_seen >= 0 && {abs (_seen - _wanted) < 0.05}) || {diag_tickTime >= _end}
    };
    _seen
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
    private _step = if (_phase in ["before", "full", "after"]) then {"refuel:" + _phase} else {""};
    private _elapsed = 0;
    if (_mode != "failed") then {
        [_truck, _car, _nozzle] call _fnc_give;
        missionNamespace setVariable ["lcmed_fuel", []];
        ["start", _nozzle, _car, _truck, _startFuel, _step] call _fnc_send;
        private _base = [_car, _startFuel] call _fnc_reportedFuel;
        if (_base < 0) then {_base = _startFuel};
        if (_mode == "full") then {
            private _deadline = diag_tickTime + 40;
            waitUntil {sleep 0.25; ([_car] call _fnc_clientFuel) >= 0.99 || {diag_tickTime >= _deadline}};
            _filled = ([_car] call _fnc_clientFuel) >= 0.99;
        } else {
            private _moved = diag_tickTime + 8;
            waitUntil {sleep 0.25; ([_car] call _fnc_clientFuel) > _base + 0.02 || {diag_tickTime >= _moved}};
            if (([_car] call _fnc_clientFuel) <= _base + 0.02) then {INFO_1("refuel start missed %1",netId _player)};
            sleep 2;
        };
        missionNamespace setVariable ["lcmed_stopped", []];
        ["stop", _nozzle, _car, _truck] call _fnc_send;
        _elapsed = [_step] call _fnc_awaitStop;
        if (_elapsed < 0) then {
            INFO_1("refuel stop missed %1",_step);
            _elapsed = 0;
        };
        sleep 1;
        _litres = [_car, _base, [_car] call _fnc_clientFuel] call _fnc_litres;
    };
    sleep 2;
    private _summary = str [netId _medic, netId _patient, netId _truck, typeOf _truck, netId _car, _litres, _arrested, _revived, _filled, netId _player, _tick, _elapsed];
    INFO_2("phase %1 %2",_phase,_summary);
};
private _fnc_spanOpen = {
    params ["_position", ["_step", ""]];
    ([_position, 0.1, "B_Truck_01_transport_F"] call _fnc_rig) params ["_source", "_sink", "_nozzle"];
    [_source, _sink, _nozzle] call _fnc_give;
    missionNamespace setVariable ["lcmed_fuel", []];
    ["start", _nozzle, _sink, _source, 0.1, _step] call _fnc_send;
    private _startFuel = [_sink, 0.1] call _fnc_reportedFuel;
    if (_startFuel < 0) then {_startFuel = 0.1};
    private _moved = diag_tickTime + 8;
    waitUntil {sleep 0.25; ([_sink] call _fnc_clientFuel) > _startFuel + 0.01 || {diag_tickTime >= _moved}};
    sleep 2;
    [_source, _sink, _nozzle, _startFuel, [_sink] call _fnc_clientFuel]
};
private _fnc_spanClose = {
    params ["_name", "_source", "_sink", "_nozzle", "_startFuel", "_preFuel", "_midFuel", "_area", ["_tracked", false], ["_preElapsed", 0], ["_step", ""]];
    sleep 2;
    missionNamespace setVariable ["lcmed_stopped", []];
    ["stop", _nozzle, _sink, _source] call _fnc_send;
    private _postElapsed = [_step] call _fnc_awaitStop;
    if (_postElapsed < 0) then {
        INFO_1("refuel stop missed %1",_step);
        _postElapsed = 0;
    };
    sleep 1;
    private _endFuel = if (_tracked) then {[_sink, _nozzle] call _fnc_trackedFuel} else {[_sink] call _fnc_clientFuel};
    private _summary = str [
        netId _source, typeOf _source, netId _sink, netId _player,
        [_sink, _startFuel, _preFuel] call _fnc_litres,
        [_sink, _midFuel, _endFuel] call _fnc_litres,
        [_sink, _preFuel, _midFuel] call _fnc_litres,
        _area,
        [_sink] call _fnc_tick,
        _preElapsed,
        _postElapsed
    ];
    INFO_2("case %1 %2",_name,_summary);
};
INFO_1("run %1",uksf_telemetry_runId);
["before", 0, "partial"] call _treat;
["full", 300, "full"] call _treat;
["failed", 360, "failed"] call _treat;
private _spanOpenResult = [[15200, 16800, 0], "refuel:client-logistics-pre"] call _fnc_spanOpen;
_spanOpenResult params ["_spanSource", "_spanSink", "_spanNozzle", "_spanStart"];
[_spanSink, _spanNozzle] call _fnc_arm;
{[_x, false] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
private _spanOff = [_spanSink, "logistics-off"] call _fnc_edge;
private _spanPreElapsed = ["refuel:client-logistics-pre", "stop"] call _fnc_mark;
["during", 60, "partial"] call _treat;
["refuel:client-logistics-post", "start"] call _fnc_mark;
{[_x, true] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
private _spanOn = [_spanSink, "logistics-on"] call _fnc_edge;
["client-logistics", _spanSource, _spanSink, _spanNozzle, _spanStart, _spanOff, _spanOn, "logistics", true, _spanPreElapsed, "refuel:client-logistics-post"] call _fnc_spanClose;
["arm", objNull, objNull, objNull] call _fnc_send;
["after", 120, "partial"] call _treat;
call compile preprocessFileLineNumbers "capturerefuelcases.sqf";
private _pauseOpen = [[15200, 16880, 0], "refuel:client-pause-pre"] call _fnc_spanOpen;
_pauseOpen params ["_pauseSource", "_pauseSink", "_pauseNozzle", "_pauseStart"];
[_pauseSink, _pauseNozzle] call _fnc_arm;
[false] call _fnc_global;
private _pauseOff = [_pauseSink, "off"] call _fnc_edge;
private _pausePreElapsed = ["refuel:client-pause-pre", "stop"] call _fnc_mark;
sleep 3;
["refuel:client-pause-post", "start"] call _fnc_mark;
[true] call _fnc_global;
private _pauseOn = [_pauseSink, "on"] call _fnc_edge;
["client-pause", _pauseSource, _pauseSink, _pauseNozzle, _pauseStart, _pauseOff, _pauseOn, "all", true, _pausePreElapsed, "refuel:client-pause-post"] call _fnc_spanClose;
["arm", objNull, objNull, objNull] call _fnc_send;
sleep 3;
INFO("done");
