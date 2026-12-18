missionNamespace setVariable ["lcmed_fnc_ratio", {
    params ["_sink", "_nozzle"];
    private _ratio = fuel _sink;
    if (!isNull _nozzle) then {
        private _tracked = _nozzle getVariable ["ace_refuel_tempFuel", -1];
        if (_tracked >= 0) then {_ratio = _tracked};
    };
    _ratio
}];
missionNamespace setVariable ["lcmed_fnc_report", {
    params ["_edge"];
    private _sink = missionNamespace getVariable ["lcmed_watch", objNull];
    if (isNull _sink) exitWith {};
    private _nozzle = missionNamespace getVariable ["lcmed_watchNozzle", objNull];
    private _ratio = [_sink, _nozzle] call (missionNamespace getVariable "lcmed_fnc_ratio");
    ["lcmed_edge", [netId _sink, _ratio, _edge]] call CBA_fnc_serverEvent;
}];
missionNamespace setVariable ["lcmed_fnc_closeStep", {
    params ["_step", "_result"];
    if (_step isNotEqualTo "") then {[42, [_step, "stop"]] call uksf_telemetry_fnc_eventEmit};
    ["lcmed_marked", [_step, "stop", _result]] call CBA_fnc_serverEvent;
}];
missionNamespace setVariable ["lcmed_paused", false];
missionNamespace setVariable ["lcmed_logisticsOff", false];
[{
    params ["_args", "_idPFH"];
    private _paused = missionNamespace getVariable ["uksf_telemetry_capturePaused", false];
    if (_paused isNotEqualTo (missionNamespace getVariable ["lcmed_paused", false])) then {
        missionNamespace setVariable ["lcmed_paused", _paused];
        [["on", "off"] select _paused] call (missionNamespace getVariable "lcmed_fnc_report");
    };
    private _logisticsOff = "logistics" in (missionNamespace getVariable ["uksf_telemetry_disabledAreas", []]);
    if (_logisticsOff isNotEqualTo (missionNamespace getVariable ["lcmed_logisticsOff", false])) then {
        missionNamespace setVariable ["lcmed_logisticsOff", _logisticsOff];
        [["logistics-on", "logistics-off"] select _logisticsOff] call (missionNamespace getVariable "lcmed_fnc_report");
    };
}, 0, []] call CBA_fnc_addPerFrameHandler;
["lcmed_refuel", {
    params ["_action", "_nozzle", "_sink", "_source", "_point", ["_fuel", -1], ["_step", ""]];
    if (_action == "sample") exitWith {
        ["lcmed_fuel", [netId _sink, fuel _sink]] call CBA_fnc_serverEvent;
    };
    if (_action == "ratio") exitWith {
        ["lcmed_fuel", [netId _sink, [_sink, _nozzle] call (missionNamespace getVariable "lcmed_fnc_ratio")]] call CBA_fnc_serverEvent;
    };
    if (_action == "arm") exitWith {
        missionNamespace setVariable ["lcmed_watch", _sink];
        missionNamespace setVariable ["lcmed_watchNozzle", _nozzle];
        missionNamespace setVariable ["lcmed_paused", missionNamespace getVariable ["uksf_telemetry_capturePaused", false]];
        missionNamespace setVariable ["lcmed_logisticsOff", "logistics" in (missionNamespace getVariable ["uksf_telemetry_disabledAreas", []])];
        ["lcmed_edge", [netId _sink, -1, "arm"]] call CBA_fnc_serverEvent;
    };
    if (isNull player || {isNull _nozzle}) exitWith {};
    if (_action == "start") then {
        if (isNull _sink || {isNull _source}) exitWith {};
        if (_step isNotEqualTo "") then {
            [42, [_step, "start"]] call uksf_telemetry_fnc_eventEmit;
            ["lcmed_marked", [_step, "start", "ok"]] call CBA_fnc_serverEvent;
        };
        if (_fuel >= 0) then {_sink setFuel _fuel};
        ["lcmed_fuel", [netId _sink, fuel _sink]] call CBA_fnc_serverEvent;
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
        [{
            !((_this select 0) in (missionNamespace getVariable ["uksf_telemetry_refuels", createHashMap]))
        }, {
            [_this select 1, "ok"] call (missionNamespace getVariable "lcmed_fnc_closeStep")
        }, [netId _nozzle + "|" + netId _sink, _step], 10, {
            [_this select 1, "undrained"] call (missionNamespace getVariable "lcmed_fnc_closeStep")
        }] call CBA_fnc_waitUntilAndExecute;
    };
}] call CBA_fnc_addEventHandler;
