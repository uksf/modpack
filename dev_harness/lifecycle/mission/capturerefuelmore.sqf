#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
private _origin = [15000, 17400, 0];
private _fnc_rig = {
    params ["_position", "_sink"];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position vectorAdd [15, 0, 0], [], 0, "CAN_COLLIDE"];
    private _nozzle = _source;
    _nozzle setVariable ["ace_refuel_isConnected", true];
    _nozzle setVariable ["ace_refuel_isRefueling", true];
    _nozzle setVariable ["ace_refuel_sink", _sink];
    [_source, _nozzle]
};
private _fnc_unit = {
    params ["_position"];
    private _unit = (createGroup [west, true]) createUnit ["B_Soldier_F", _position, [], 0, "CAN_COLLIDE"];
    _unit disableAI "ALL";
    _unit
};
private _fnc_stop = {
    params ["_nozzle"];
    _nozzle setVariable ["ace_refuel_isRefueling", false];
    _nozzle setVariable ["ace_refuel_isConnected", false];
};
private _fnc_shared = {
    params ["_position", "_container", "_reverse", "_flush"];
    private _sink = createVehicle [["C_Offroad_01_F", "Land_CanisterFuel_F"] select _container, _position, [], 0, "CAN_COLLIDE"];
    private _left = [_position, _sink] call _fnc_rig;
    private _right = [_position vectorAdd [4, 0, 0], _sink] call _fnc_rig;
    private _leftPlayer = [_position vectorAdd [0, 12, 0]] call _fnc_unit;
    private _rightPlayer = [_position vectorAdd [4, 12, 0]] call _fnc_unit;
    private _leftNozzle = _left select 1;
    private _rightNozzle = _right select 1;
    private _source = _left select 0;
    _leftNozzle setVariable ["ace_refuel_user", _leftPlayer];
    _rightNozzle setVariable ["ace_refuel_user", _rightPlayer];
    private _first = [_leftNozzle, _rightNozzle] select _reverse;
    private _second = [_rightNozzle, _leftNozzle] select _reverse;
    if (_container) then {
        _sink setVariable ["ace_refuel_currentFuelCargo", 10];
        [_source, _sink, 0, true, _leftNozzle] call uksf_telemetry_fnc_captureRefuel;
        [_source, _sink, 0, true, _rightNozzle] call uksf_telemetry_fnc_captureRefuel;
        _sink setVariable ["ace_refuel_currentFuelCargo", [13, 14] select _reverse];
        [_source, _sink, 99, true, _first] call uksf_telemetry_fnc_captureRefuel;
        _sink setVariable ["ace_refuel_currentFuelCargo", 17];
        [_source, _sink, 99, true, _second] call uksf_telemetry_fnc_captureRefuel;
    } else {
        private _capacity = getNumber (configOf _sink >> "ace_refuel_fuelCapacity");
        if (_capacity == 0) then {_capacity = getNumber (configOf _sink >> "fuelCapacity")};
        _sink setFuel 0;
        _leftNozzle setVariable ["ace_refuel_tempFuel", 0];
        _rightNozzle setVariable ["ace_refuel_tempFuel", 0];
        [_source, _sink, 0, false, _leftNozzle] call uksf_telemetry_fnc_captureRefuel;
        [_source, _sink, 0, false, _rightNozzle] call uksf_telemetry_fnc_captureRefuel;
        _first setVariable ["ace_refuel_tempFuel", ([3, 4] select _reverse) / _capacity];
        [_source, _sink, 99, false, _first] call uksf_telemetry_fnc_captureRefuel;
        _second setVariable ["ace_refuel_tempFuel", ([4, 3] select _reverse) / _capacity];
        [_source, _sink, 99, false, _second] call uksf_telemetry_fnc_captureRefuel;
    };
    if (_flush) then {
        [0] call uksf_telemetry_fnc_captureRefuelEnd;
    } else {
        {_x call _fnc_stop} forEach [_leftNozzle, _rightNozzle];
        [3] call uksf_telemetry_fnc_captureRefuelEnd;
    };
    deleteVehicle _leftNozzle;
    deleteVehicle _rightNozzle;
    [netId _sink, netId _leftPlayer, netId _rightPlayer]
};

private _delayedSink = createVehicle ["C_Offroad_01_F", _origin, [], 0, "CAN_COLLIDE"];
([_origin, _delayedSink] call _fnc_rig) params ["_delayedSource", "_delayedNozzle"];
[_delayedSource, _delayedSink, 2, false, _delayedNozzle] call uksf_telemetry_fnc_captureRefuel;
private _delayedDeadline = diag_tickTime + 2;
waitUntil {
    sleep 0.05;
    _delayedNozzle setVariable ["ace_refuel_isConnected", true];
    _delayedNozzle setVariable ["ace_refuel_isRefueling", true];
    diag_tickTime >= _delayedDeadline
};
private _delayedOpen = -1;
{
    if ((_y select 6) isEqualTo _delayedNozzle && {(_y select 1) isEqualTo _delayedSink}) then {_delayedOpen = _y select 3};
} forEach uksf_telemetry_refuels;
[_delayedSource, _delayedSink, 3, false, _delayedNozzle] call uksf_telemetry_fnc_captureRefuel;
[_delayedNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _delayedNozzle;
private _delayedSummary = str [netId _delayedSink, _delayedOpen];
INFO_2("case %1 %2","delayed",_delayedSummary);

private _pairForward = [_origin vectorAdd [40, 0, 0], true, false, false] call _fnc_shared;
private _pairReverse = [_origin vectorAdd [40, 30, 0], true, true, false] call _fnc_shared;
private _pairSummary = str (_pairForward + _pairReverse);
INFO_2("case %1 %2","same-pair",_pairSummary);
private _flushForward = [_origin vectorAdd [80, 0, 0], true, false, true] call _fnc_shared;
private _flushReverse = [_origin vectorAdd [80, 30, 0], true, true, true] call _fnc_shared;
private _flushSummary = str (_flushForward + _flushReverse);
INFO_2("case %1 %2","same-flush",_flushSummary);
private _tankForward = [_origin vectorAdd [320, 0, 0], false, false, false] call _fnc_shared;
private _tankReverse = [_origin vectorAdd [320, 30, 0], false, true, false] call _fnc_shared;
private _tankSummary = str (_tankForward + _tankReverse);
INFO_2("case %1 %2","tank-pair",_tankSummary);
private _tankFlushForward = [_origin vectorAdd [360, 0, 0], false, false, true] call _fnc_shared;
private _tankFlushReverse = [_origin vectorAdd [360, 30, 0], false, true, true] call _fnc_shared;
private _tankFlushSummary = str (_tankFlushForward + _tankFlushReverse);
INFO_2("case %1 %2","tank-flush",_tankFlushSummary);

private _restartUnitA = [_origin vectorAdd [120, 12, 0]] call _fnc_unit;
private _restartUnitB = [_origin vectorAdd [120, 16, 0]] call _fnc_unit;
private _restartSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [120, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [120, 0, 0], _restartSink] call _fnc_rig) params ["_restartSource", "_restartNozzle"];
_restartNozzle setVariable ["ace_refuel_user", _restartUnitA, true];
[_restartSource, _restartSink, 3, false, _restartNozzle] call uksf_telemetry_fnc_captureRefuel;
[_restartNozzle] call _fnc_stop;
_restartNozzle setVariable ["ace_refuel_isConnected", true, true];
_restartNozzle setVariable ["ace_refuel_isRefueling", true, true];
_restartNozzle setVariable ["ace_refuel_user", _restartUnitB, true];
[_restartSource, _restartSink, 2, false, _restartNozzle] call uksf_telemetry_fnc_captureRefuel;
[_restartNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _restartNozzle;
private _restartSummary = str [netId _restartSink, netId _restartUnitA, netId _restartUnitB];
INFO_2("case %1 %2","restart",_restartSummary);

private _reuseSinkA = createVehicle ["C_Offroad_01_F", _origin vectorAdd [160, 0, 0], [], 0, "CAN_COLLIDE"];
private _reuseSinkB = createVehicle ["C_Offroad_01_F", _origin vectorAdd [160, 20, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [160, 0, 0], _reuseSinkA] call _fnc_rig) params ["_reuseSource", "_reuseNozzle"];
[_reuseSource, _reuseSinkA, 3, false, _reuseNozzle] call uksf_telemetry_fnc_captureRefuel;
[_reuseSource, _reuseSinkB, 4, false, _reuseNozzle] call uksf_telemetry_fnc_captureRefuel;
[_reuseNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _reuseNozzle;
private _reuseSummary = str [netId _reuseSinkA, netId _reuseSinkB];
INFO_2("case %1 %2","reuse",_reuseSummary);

private _sweptSinkA = createVehicle ["C_Offroad_01_F", _origin vectorAdd [200, 0, 0], [], 0, "CAN_COLLIDE"];
private _sweptSinkB = createVehicle ["C_Offroad_01_F", _origin vectorAdd [200, 20, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [200, 0, 0], _sweptSinkA] call _fnc_rig) params ["_sweptSource", "_sweptNozzle"];
_sweptNozzle setVariable ["ace_refuel_tempFuel", 0.8];
[_sweptSource, _sweptSinkA, 3, false, _sweptNozzle] call uksf_telemetry_fnc_captureRefuel;
[_sweptNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
_sweptNozzle setVariable ["ace_refuel_isConnected", true, true];
_sweptNozzle setVariable ["ace_refuel_isRefueling", true, true];
_sweptNozzle setVariable ["ace_refuel_tempFuel", 0.1];
[_sweptSource, _sweptSinkB, 4, false, _sweptNozzle] call uksf_telemetry_fnc_captureRefuel;
[_sweptNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _sweptNozzle;
private _sweptSummary = str [netId _sweptSinkA, netId _sweptSinkB];
INFO_2("case %1 %2","reuse-swept",_sweptSummary);

private _dustSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [240, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [240, 0, 0], _dustSink] call _fnc_rig) params ["_dustSource", "_dustNozzle"];
[_dustSource, _dustSink, 0.004, false, _dustNozzle] call uksf_telemetry_fnc_captureRefuel;
[_dustNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _dustNozzle;
INFO_2("case %1 %2","dust",str [netId _dustSink]);

private _endSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [280, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [280, 0, 0], _endSink] call _fnc_rig) params ["_endSource", "_endNozzle"];
[_endSource, _endSink, 1, false, _endNozzle] call uksf_telemetry_fnc_captureRefuel;
[-1] call uksf_telemetry_fnc_captureRefuelEnd;
private _endKept = count uksf_telemetry_refuels;
[_endNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _endNozzle;
private _endSummary = str [netId _endSink, _endKept];
INFO_2("case %1 %2","end-arg",_endSummary);
