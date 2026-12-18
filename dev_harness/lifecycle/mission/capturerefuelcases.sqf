#define PREFIX lcmed
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
private _origin = [15000, 17000, 0];
private _fnc_unit = {
    params ["_position"];
    private _unit = (createGroup [west, true]) createUnit ["B_Soldier_F", _position, [], 0, "CAN_COLLIDE"];
    _unit disableAI "ALL";
    _unit
};
private _fnc_rig = {
    params ["_position", "_sink", "_player"];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position vectorAdd [15, 0, 0], [], 0, "CAN_COLLIDE"];
    private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _position vectorAdd [4, 0, 0], [], 0, "CAN_COLLIDE"];
    _nozzle setVariable ["ace_refuel_isConnected", true, true];
    _nozzle setVariable ["ace_refuel_isRefueling", true, true];
    _nozzle setVariable ["ace_refuel_sink", _sink, true];
    if (!isNull _player) then {_nozzle setVariable ["ace_refuel_user", _player, true]};
    [_source, _nozzle]
};
private _fnc_tick = {
    params ["_source", "_sink", "_litres", "_container", "_nozzle"];
    ["ace_refuel_tick", [_source, _sink, _litres, _container, _nozzle]] call CBA_fnc_localEvent;
};
private _fnc_close = {
    params ["_nozzle"];
    if (!isNull _nozzle) then {
        _nozzle setVariable ["ace_refuel_isRefueling", false, true];
        _nozzle setVariable ["ace_refuel_isConnected", false, true];
    };
    [3] call uksf_telemetry_fnc_captureRefuelEnd;
};

private _transferSink = createVehicle ["C_Offroad_01_F", _origin, [], 0, "CAN_COLLIDE"];
private _transferPlayer = [_origin vectorAdd [0, 8, 0]] call _fnc_unit;
([_origin, _transferSink, _transferPlayer] call _fnc_rig) params ["_transferSource", "_transferNozzle"];
[_transferSource, _transferSink, 1.25, false, _transferNozzle] call _fnc_tick;
[_transferSource, _transferSink, 2.5, false, _transferNozzle] call _fnc_tick;
[_transferNozzle] call _fnc_close;
private _transferSummary = str [netId _transferSource, typeOf _transferSource, netId _transferSink, netId _transferPlayer, 3.75];
INFO_2("case %1 %2","transfer",_transferSummary);
deleteVehicle _transferNozzle;

private _fillSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [40, 0, 0], [], 0, "CAN_COLLIDE"];
([_origin vectorAdd [40, 0, 0], _fillSink, objNull] call _fnc_rig) params ["_fillSource", "_fillNozzle"];
private _flow = -1;
private _flowConfig = configOf _fillSink >> "ace_refuel_flowRate";
if (isNumber _flowConfig) then {_flow = getNumber _flowConfig};
private _aceRate = ace_refuel_rate;
private _cargoRate = ace_refuel_cargoRate;
private _rate = _aceRate;
if (_flow >= 0) then {_rate = _flow * _aceRate};
private _added = -(_rate / 2);
[_fillSource, _fillSink, _added, false, _fillNozzle] call _fnc_tick;
[_fillNozzle] call _fnc_close;
private _fillSummary = str [netId _fillSource, typeOf _fillSource, netId _fillSink, "", _flow, _aceRate, _cargoRate, 0, _added];
INFO_2("case %1 %2","fill",_fillSummary);
deleteVehicle _fillNozzle;

private _pairSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [80, 0, 0], [], 0, "CAN_COLLIDE"];
private _leftPlayer = [_origin vectorAdd [80, 8, 0]] call _fnc_unit;
private _rightPlayer = [_origin vectorAdd [84, 8, 0]] call _fnc_unit;
([_origin vectorAdd [80, 0, 0], _pairSink, _leftPlayer] call _fnc_rig) params ["_leftSource", "_leftNozzle"];
([_origin vectorAdd [84, 0, 0], _pairSink, _rightPlayer] call _fnc_rig) params ["_rightSource", "_rightNozzle"];
[_rightSource, _pairSink, 4, false, _rightNozzle] call _fnc_tick;
[_leftSource, _pairSink, 3, false, _leftNozzle] call _fnc_tick;
[_leftNozzle] call _fnc_close;
[_rightNozzle] call _fnc_close;
private _pairSummary = str [netId _leftSource, typeOf _leftSource, netId _pairSink, netId _leftPlayer, 3, netId _rightSource, typeOf _rightSource, netId _rightPlayer, 4];
INFO_2("case %1 %2","two-nozzles",_pairSummary);
deleteVehicle _leftNozzle;
deleteVehicle _rightNozzle;

private _changeSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [120, 0, 0], [], 0, "CAN_COLLIDE"];
private _firstPlayer = [_origin vectorAdd [120, 8, 0]] call _fnc_unit;
private _secondPlayer = [_origin vectorAdd [120, 12, 0]] call _fnc_unit;
([_origin vectorAdd [120, 0, 0], _changeSink, _firstPlayer] call _fnc_rig) params ["_changeSource", "_changeNozzle"];
[_changeSource, _changeSink, 7, false, _changeNozzle] call _fnc_tick;
_changeNozzle setVariable ["ace_refuel_user", _secondPlayer, true];
[_changeSource, _changeSink, 2, false, _changeNozzle] call _fnc_tick;
[_changeNozzle] call _fnc_close;
private _changeSummary = str [netId _changeSource, typeOf _changeSource, netId _changeSink, netId _firstPlayer, 7, netId _secondPlayer, 2];
INFO_2("case %1 %2","player-change",_changeSummary);
deleteVehicle _changeNozzle;

private _staleSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [160, 0, 0], [], 0, "CAN_COLLIDE"];
private _stalePlayer = [_origin vectorAdd [160, 8, 0]] call _fnc_unit;
([_origin vectorAdd [160, 0, 0], _staleSink, _stalePlayer] call _fnc_rig) params ["_staleSource", "_staleNozzle"];
private _staleStart = diag_tickTime;
[_staleSource, _staleSink, 1, false, _staleNozzle] call _fnc_tick;
private _staleDeadline = diag_tickTime + 8;
waitUntil {sleep 0.2; uksf_telemetry_refuelHandler < 0 || {diag_tickTime >= _staleDeadline}};
private _staleElapsed = diag_tickTime - _staleStart;
private _staleSummary = str [netId _staleSource, typeOf _staleSource, netId _staleSink, netId _stalePlayer, 1, uksf_telemetry_refuelHandler, _staleElapsed];
INFO_2("case %1 %2","stale",_staleSummary);
deleteVehicle _staleNozzle;

private _lateSink = createVehicle ["C_Offroad_01_F", _origin vectorAdd [200, 0, 0], [], 0, "CAN_COLLIDE"];
private _latePlayer = [_origin vectorAdd [200, 8, 0]] call _fnc_unit;
([_origin vectorAdd [200, 0, 0], _lateSink, objNull] call _fnc_rig) params ["_lateSource", "_lateNozzle"];
[_lateSource, _lateSink, 1.5, false, _lateNozzle] call _fnc_tick;
_lateNozzle setVariable ["uksf_telemetry_refuelUser", _latePlayer, true];
[_lateSource, _lateSink, 2.5, false, _lateNozzle] call _fnc_tick;
[_lateNozzle] call _fnc_close;
private _lateSummary = str [netId _lateSource, typeOf _lateSource, netId _lateSink, netId _latePlayer, 4];
INFO_2("case %1 %2","late-player",_lateSummary);
deleteVehicle _lateNozzle;
