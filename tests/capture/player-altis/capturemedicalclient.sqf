["lcmed_refuel", {
    params ["_action", "_nozzle", "_sink", "_source", "_point", ["_fuel", -1], ["_step", ""]];
    if (_action == "sample") exitWith {
        ["lcmed_fuel", [netId _sink, fuel _sink]] call CBA_fnc_serverEvent;
    };
    if (isNull player || {isNull _nozzle}) exitWith {};
    if (_action == "start") then {
        if (isNull _sink || {isNull _source}) exitWith {};
        if (_fuel >= 0) then {_sink setFuel _fuel};
        ["lcmed_fuel", [netId _sink, fuel _sink]] call CBA_fnc_serverEvent;
        detach _nozzle;
        _nozzle attachTo [_sink, _point];
        _nozzle setVariable ["ace_refuel_sink", _sink, true];
        _nozzle setVariable ["ace_refuel_isConnected", true, true];
        _nozzle setVariable ["ace_refuel_user", player, true];
        _sink setVariable ["ace_refuel_nozzle", _nozzle, true];
        _source setVariable ["ace_refuel_fuelCounter", 0, true];
        [player, _nozzle] call ace_refuel_fnc_turnOn;
        ["ace_refuel_refuel", [_sink, _nozzle, false]] call CBA_fnc_serverEvent;
        ["lcmed_marked", [_step, "start", "ok"]] call CBA_fnc_serverEvent;
    };
    if (_action == "stop") then {
        [player, _nozzle] call ace_refuel_fnc_turnOff;
    };
}] call CBA_fnc_addEventHandler;
