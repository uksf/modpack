missionNamespace setVariable ["lcmed_fnc_closeStep", {
    params ["_step", "_ratio", "_result"];
    if (_step isNotEqualTo "") then {[42, [_step, "stop"]] call uksf_telemetry_fnc_eventEmit};
    ["lcmed_marked", [_step, "stop", _result, _ratio]] call CBA_fnc_serverEvent;
}];
["lcmed_refuel", {
    params ["_action", "_nozzle", "_sink", "_source", "_point", ["_fuel", -1], ["_step", ""]];
    if (_action == "sample") exitWith {
        ["lcmed_fuel", [netId _sink, fuel _sink]] call CBA_fnc_serverEvent;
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
        private _ratio = fuel _sink;
        if (!isNull _nozzle) then {
            private _tracked = _nozzle getVariable ["ace_refuel_tempFuel", -1];
            if (_tracked >= 0) then {_ratio = _tracked};
        };
        [player, _nozzle] call ace_refuel_fnc_turnOff;
        [{
            !((_this select 0) in (missionNamespace getVariable ["uksf_telemetry_refuels", createHashMap]))
        }, {
            [_this select 1, _this select 2, "ok"] call (missionNamespace getVariable "lcmed_fnc_closeStep")
        }, [netId _nozzle + "|" + netId _sink, _step, _ratio], 10, {
            [_this select 1, _this select 2, "undrained"] call (missionNamespace getVariable "lcmed_fnc_closeStep")
        }] call CBA_fnc_waitUntilAndExecute;
    };
}] call CBA_fnc_addEventHandler;
