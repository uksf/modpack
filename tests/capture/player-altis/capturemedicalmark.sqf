["lcmed_marked", {missionNamespace setVariable ["lcmed_marked", _this]}] call CBA_fnc_addEventHandler;
private _fnc_awaitMark = {
    params ["_step", "_state"];
    private _end = diag_tickTime + 15;
    waitUntil {
        sleep 0.05;
        private _seen = missionNamespace getVariable ["lcmed_marked", []];
        ((_seen param [0, ""]) isEqualTo _step && {(_seen param [1, ""]) isEqualTo _state}) || {diag_tickTime >= _end}
    };
    private _seen = missionNamespace getVariable ["lcmed_marked", []];
    if ((_seen param [0, ""]) isNotEqualTo _step || {(_seen param [1, ""]) isNotEqualTo _state}) exitWith {_state + " timeout"};
    _seen param [2, "missing"]
};
private _fnc_closeStep = {
    params ["_nozzle", "_sink", "_source", "_step"];
    ["stop", _nozzle, _sink, _source, -1, _step] call _fnc_send;
    private _key = netId _nozzle + "|" + netId _sink;
    private _end = diag_tickTime + 15;
    private _drained = false;
    waitUntil {
        sleep 0.05;
        _drained = !(_nozzle getVariable ["ace_refuel_isRefueling", false]) && {!(_key in uksf_telemetry_refuels)};
        _drained || {diag_tickTime >= _end}
    };
    if (_step isNotEqualTo "") then {[42, [_step, "stop"]] call uksf_telemetry_fnc_eventEmit};
    [["undrained", "ok"] select _drained, [_sink] call _fnc_clientFuel]
};
