#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
private _origin = [15000, 17400, 0];
private _fnc_rig = {
    params ["_position", "_sink"];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position, [], 0, "CAN_COLLIDE"];
    private _nozzle = createVehicle ["Land_HelipadEmpty_F", _position vectorAdd [4, 0, 0], [], 0, "CAN_COLLIDE"];
    _nozzle setVariable ["ace_refuel_isConnected", true, true];
    _nozzle setVariable ["ace_refuel_isRefueling", true, true];
    _nozzle setVariable ["ace_refuel_sink", _sink, true];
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
    _nozzle setVariable ["ace_refuel_isRefueling", false, true];
    _nozzle setVariable ["ace_refuel_isConnected", false, true];
};

private _delayedSink = createVehicle ["C_Offroad_01_F", _origin, [], 0, "CAN_COLLIDE"];
([_origin, _delayedSink] call _fnc_rig) params ["_delayedSource", "_delayedNozzle"];
[_delayedSource, _delayedSink, 2, false, _delayedNozzle] call uksf_telemetry_fnc_captureRefuel;
private _delayedDeadline = diag_tickTime + 2;
waitUntil {
    sleep 0.05;
    _delayedNozzle setVariable ["ace_refuel_isConnected", true, true];
    _delayedNozzle setVariable ["ace_refuel_isRefueling", true, true];
    diag_tickTime >= _delayedDeadline
};
private _delayedKey = str (hashValue _delayedNozzle) + "|" + str (hashValue _delayedSink);
private _delayedOpen = (uksf_telemetry_refuels getOrDefault [_delayedKey, []]) param [3, -1];
[_delayedSource, _delayedSink, 3, false, _delayedNozzle] call uksf_telemetry_fnc_captureRefuel;
[_delayedNozzle] call _fnc_stop;
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle _delayedNozzle;
private _delayedSummary = str [netId _delayedSink, _delayedOpen];
INFO_2("case %1 %2","delayed",_delayedSummary);

private _pairSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [40, 0, 0], [], 0, "CAN_COLLIDE"];
private _pairSource = createVehicle ["B_Truck_01_fuel_F", _origin vectorAdd [40, 8, 0], [], 0, "CAN_COLLIDE"];
private _pairLeft = [_origin vectorAdd [40, 0, 0], _pairSink] call _fnc_rig;
private _pairRight = [_origin vectorAdd [44, 0, 0], _pairSink] call _fnc_rig;
private _leftPlayer = [_origin vectorAdd [40, 12, 0]] call _fnc_unit;
private _rightPlayer = [_origin vectorAdd [44, 12, 0]] call _fnc_unit;
(_pairLeft select 1) setVariable ["ace_refuel_user", _leftPlayer, true];
(_pairRight select 1) setVariable ["ace_refuel_user", _rightPlayer, true];
[_pairSource, _pairSink, 3, false, _pairLeft select 1] call uksf_telemetry_fnc_captureRefuel;
[_pairSource, _pairSink, 4, false, _pairRight select 1] call uksf_telemetry_fnc_captureRefuel;
{_x call _fnc_stop} forEach [_pairLeft select 1, _pairRight select 1];
[3] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle (_pairLeft select 1);
deleteVehicle (_pairRight select 1);
private _pairSummary = str [netId _pairSink, netId _leftPlayer, netId _rightPlayer];
INFO_2("case %1 %2","same-pair",_pairSummary);

private _flushSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [80, 0, 0], [], 0, "CAN_COLLIDE"];
private _flushSource = createVehicle ["B_Truck_01_fuel_F", _origin vectorAdd [80, 8, 0], [], 0, "CAN_COLLIDE"];
private _flushLeft = [_origin vectorAdd [80, 0, 0], _flushSink] call _fnc_rig;
private _flushRight = [_origin vectorAdd [84, 0, 0], _flushSink] call _fnc_rig;
private _flushLeftPlayer = [_origin vectorAdd [80, 12, 0]] call _fnc_unit;
private _flushRightPlayer = [_origin vectorAdd [84, 12, 0]] call _fnc_unit;
(_flushLeft select 1) setVariable ["ace_refuel_user", _flushLeftPlayer, true];
(_flushRight select 1) setVariable ["ace_refuel_user", _flushRightPlayer, true];
[_flushSource, _flushSink, 3, false, _flushLeft select 1] call uksf_telemetry_fnc_captureRefuel;
[_flushSource, _flushSink, 4, false, _flushRight select 1] call uksf_telemetry_fnc_captureRefuel;
[0] call uksf_telemetry_fnc_captureRefuelEnd;
deleteVehicle (_flushLeft select 1);
deleteVehicle (_flushRight select 1);
private _flushSummary = str [netId _flushSink, netId _flushLeftPlayer, netId _flushRightPlayer];
INFO_2("case %1 %2","same-flush",_flushSummary);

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
