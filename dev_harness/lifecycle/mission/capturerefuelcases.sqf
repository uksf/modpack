#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
private _origin = [15000, 17000, 0];
private _fnc_rig = {
    params ["_position", "_sink"];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position, [], 0, "CAN_COLLIDE"];
    private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _position vectorAdd [4, 0, 0], [], 0, "CAN_COLLIDE"];
    _nozzle setVariable ["ace_refuel_isConnected", true, true];
    _nozzle setVariable ["ace_refuel_isRefueling", true, true];
    [_source, _nozzle]
};
private _fnc_stop = {
    params ["_nozzle"];
    if (!isNull _nozzle) then {
        _nozzle setVariable ["ace_refuel_isRefueling", false, true];
        _nozzle setVariable ["ace_refuel_isConnected", false, true];
    };
    [3] call uksf_telemetry_fnc_captureRefuelEnd;
    deleteVehicle _nozzle;
};
private _fnc_unit = {
    params ["_position"];
    private _unit = (createGroup [west, true]) createUnit ["B_Soldier_F", _position, [], 0, "CAN_COLLIDE"];
    _unit disableAI "ALL";
    _unit
};
private _fnc_capacity = {
    params ["_sink"];
    private _capacity = getNumber (configOf _sink >> "ace_refuel_fuelCapacity");
    if (_capacity == 0) then {_capacity = getNumber (configOf _sink >> "fuelCapacity")};
    _capacity
};

private _car = createVehicle ["C_Offroad_01_F", _origin, [], 0, "CAN_COLLIDE"];
private _capacity = [_car] call _fnc_capacity;
([_origin, _car] call _fnc_rig) params ["_source", "_nozzle"];
_nozzle setVariable ["ace_refuel_tempFuel", (_capacity - 10) / _capacity];
[_source, _car, 0, false, _nozzle] call uksf_telemetry_fnc_captureRefuel;
_nozzle setVariable ["ace_refuel_tempFuel", 1];
[_source, _car, -5, false, _nozzle] call uksf_telemetry_fnc_captureRefuel;
[_nozzle] call _fnc_stop;
INFO_2("case %1 %2","vehicle-fill",str [netId _car]);

private _can = createVehicle ["Land_CanisterFuel_F", _origin vectorAdd [30, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [30, 0, 0], _can] call _fnc_rig) params ["_canSource", "_canNozzle"];
_can setVariable ["ace_refuel_currentFuelCargo", 90, true];
[_canSource, _can, 0, true, _canNozzle] call uksf_telemetry_fnc_captureRefuel;
_can setVariable ["ace_refuel_currentFuelCargo", 100, true];
[_canSource, _can, -5, true, _canNozzle] call uksf_telemetry_fnc_captureRefuel;
[_canNozzle] call _fnc_stop;
INFO_2("case %1 %2","container-fill",str [netId _can]);

private _partialSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [60, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [60, 0, 0], _partialSink] call _fnc_rig) params ["_partialSource", "_partialNozzle"];
[_partialSource, _partialSink, 4, false, _partialNozzle] call uksf_telemetry_fnc_captureRefuel;
[_partialNozzle] call _fnc_stop;
INFO_2("case %1 %2","partial",str [netId _partialSink]);

private _ratioSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [90, 0, 0], [], 0, "CAN_COLLIDE"];
private _ratioCapacity = [_ratioSink] call _fnc_capacity;
([_origin vectorAdd [90, 0, 0], _ratioSink] call _fnc_rig) params ["_ratioSource", "_ratioNozzle"];
_ratioNozzle setVariable ["ace_refuel_tempFuel", 0];
[_ratioSource, _ratioSink, 0, false, _ratioNozzle] call uksf_telemetry_fnc_captureRefuel;
_ratioNozzle setVariable ["ace_refuel_tempFuel", 4 / _ratioCapacity];
[_ratioSource, _ratioSink, 99, false, _ratioNozzle] call uksf_telemetry_fnc_captureRefuel;
[_ratioNozzle] call _fnc_stop;
INFO_2("case %1 %2","ratio-partial",str [netId _ratioSink]);

private _serverUnit = [_origin vectorAdd [120, 8, 0]] call _fnc_unit;
private _serverSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [120, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [120, 0, 0], _serverSink] call _fnc_rig) params ["_serverSource", "_serverNozzle"];
[_serverSource, _serverSink, 1, false, _serverNozzle] call uksf_telemetry_fnc_captureRefuel;
_serverNozzle setVariable ["ace_refuel_user", _serverUnit, true];
[_serverSource, _serverSink, 1, false, _serverNozzle] call uksf_telemetry_fnc_captureRefuel;
[_serverNozzle] call _fnc_stop;
private _serverSummary = str [netId _serverSink, netId _serverUnit];
INFO_2("case %1 %2","server-user",_serverSummary);

private _startedUnit = [_origin vectorAdd [150, 8, 0]] call _fnc_unit;
private _startedSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [150, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [150, 0, 0], _startedSink] call _fnc_rig) params ["_startedSource", "_startedNozzle"];
_startedNozzle setVariable ["uksf_telemetry_refuelUser", _startedUnit];
[_startedSource, _startedSink, 1, false, _startedNozzle] call uksf_telemetry_fnc_captureRefuel;
[_startedNozzle] call _fnc_stop;
private _startedSummary = str [netId _startedSink, netId _startedUnit];
INFO_2("case %1 %2","started-user",_startedSummary);

private _firstUnit = [_origin vectorAdd [180, 8, 0]] call _fnc_unit;
private _secondUnit = [_origin vectorAdd [180, 12, 0]] call _fnc_unit;
private _laterSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [180, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [180, 0, 0], _laterSink] call _fnc_rig) params ["_laterSource", "_laterNozzle"];
isNil {
    _laterNozzle setVariable ["uksf_telemetry_refuelUser", _firstUnit];
    _laterNozzle setVariable ["ace_refuel_user", _firstUnit, true];
    [_laterSource, _laterSink, 7, false, _laterNozzle] call uksf_telemetry_fnc_captureRefuel;
    _laterNozzle setVariable ["ace_refuel_user", _secondUnit, true];
    _laterNozzle setVariable ["ace_refuel_isRefueling", false, true];
    _laterNozzle setVariable ["ace_refuel_isConnected", false, true];
    [0] call uksf_telemetry_fnc_captureRefuelEnd;
    deleteVehicle _laterNozzle;
};
private _laterSummary = str [netId _laterSink, netId _secondUnit];
INFO_2("case %1 %2","later-user",_laterSummary);

private _emptySink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [210, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [210, 0, 0], _emptySink] call _fnc_rig) params ["_emptySource", "_emptyNozzle"];
[_emptySource, _emptySink, 1, false, _emptyNozzle] call uksf_telemetry_fnc_captureRefuel;
deleteVehicle _emptyNozzle;
[objNull] call _fnc_stop;
INFO_2("case %1 %2","no-user",str [netId _emptySink]);

private _leftSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [240, 0, 0], [], 0, "CAN_COLLIDE"];
private _rightSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [270, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [240, 0, 0], _leftSink] call _fnc_rig) params ["_leftSource", "_leftNozzle"];
([_origin vectorAdd [270, 0, 0], _rightSink] call _fnc_rig) params ["_rightSource", "_rightNozzle"];
[_leftSource, _leftSink, 1, false, _leftNozzle] call uksf_telemetry_fnc_captureRefuel;
[_rightSource, _rightSink, 1, false, _rightNozzle] call uksf_telemetry_fnc_captureRefuel;
{
    _x setVariable ["ace_refuel_isConnected", true, true];
    _x setVariable ["ace_refuel_isRefueling", true, true];
} forEach [_leftNozzle, _rightNozzle];
[3] call uksf_telemetry_fnc_captureRefuelEnd;
[_leftSource, _leftSink, 2, false, _leftNozzle] call uksf_telemetry_fnc_captureRefuel;
[_rightSource, _rightSink, 3, false, _rightNozzle] call uksf_telemetry_fnc_captureRefuel;
_leftNozzle setVariable ["ace_refuel_isRefueling", false, true];
_rightNozzle setVariable ["ace_refuel_isRefueling", false, true];
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _leftNozzle;
deleteVehicle _rightNozzle;
private _pairSummary = str [netId _leftSink, netId _rightSink];
INFO_2("case %1 %2","two-nozzles",_pairSummary);

private _disconnectSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [300, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [300, 0, 0], _disconnectSink] call _fnc_rig) params ["_disconnectSource", "_disconnectNozzle"];
[_disconnectSource, _disconnectSink, 2, false, _disconnectNozzle] call uksf_telemetry_fnc_captureRefuel;
_disconnectNozzle setVariable ["ace_refuel_isConnected", false, true];
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _disconnectNozzle;
INFO_2("case %1 %2","disconnect",str [netId _disconnectSink]);

private _deadSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [330, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [330, 0, 0], _deadSink] call _fnc_rig) params ["_deadSource", "_deadNozzle"];
_deadNozzle setVariable ["ace_refuel_tempFuel", nil];
_deadNozzle setVariable ["uksf_telemetry_refuelRatio", nil];
[_deadSource, _deadSink, 2, false, _deadNozzle] call uksf_telemetry_fnc_captureRefuel;
private _deadStored = (uksf_telemetry_refuels getOrDefault [hashValue _deadNozzle, []]) param [3, -1];
_deadNozzle setPos (_origin vectorAdd [330, 80, 0]);
_deadSink setDamage 1;
private _deadDeadline = diag_tickTime + 3;
waitUntil {sleep 0.05; !alive _deadSink || {diag_tickTime >= _deadDeadline}};
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _deadNozzle;
private _deadSummary = str [netId _deadSink, _deadStored];
INFO_2("case %1 %2","sink-dead",_deadSummary);

private _areaSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [360, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [360, 0, 0], _areaSink] call _fnc_rig) params ["_areaSource", "_areaNozzle"];
[_areaSource, _areaSink, 2, false, _areaNozzle] call uksf_telemetry_fnc_captureRefuel;
private _areaBefore = uksf_telemetry_refuelHandler;
["logistics", false] call uksf_telemetry_fnc_areaHandlers;
private _areaAfter = uksf_telemetry_refuelHandler;
private _areaSummary = str [netId _areaSink, _areaBefore, _areaAfter];
INFO_2("case %1 %2","area-off",_areaSummary);
deleteVehicle _areaNozzle;
["logistics", true] call uksf_telemetry_fnc_areaHandlers;

private _stopSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [390, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [390, 0, 0], _stopSink] call _fnc_rig) params ["_stopSource", "_stopNozzle"];
[_stopSource, _stopSink, 3, false, _stopNozzle] call uksf_telemetry_fnc_captureRefuel;
private _stopBefore = uksf_telemetry_refuelHandler;
[0] call uksf_telemetry_fnc_captureRefuelEnd;
private _stopAfter = uksf_telemetry_refuelHandler;
private _stopSummary = str [netId _stopSink, _stopBefore, _stopAfter];
INFO_2("case %1 %2","capture-stop",_stopSummary);
deleteVehicle _stopNozzle;

private _stuckSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [420, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [420, 0, 0], _stuckSink] call _fnc_rig) params ["_stuckSource", "_stuckNozzle"];
[_stuckSource, _stuckSink, 1, false, _stuckNozzle] call uksf_telemetry_fnc_captureRefuel;
_stuckNozzle setVariable ["ace_refuel_isRefueling", false, true];
_stuckNozzle setVariable ["ace_refuel_isConnected", false, true];
private _stuckDeadline = diag_tickTime + 3;
waitUntil {sleep 0.05; uksf_telemetry_refuelHandler < 0 || {diag_tickTime >= _stuckDeadline}};
private _stuckHandler = uksf_telemetry_refuelHandler;
deleteVehicle _stuckNozzle;
private _stuckSummary = str [netId _stuckSink, _stuckHandler];
INFO_2("case %1 %2","stuck",_stuckSummary);
