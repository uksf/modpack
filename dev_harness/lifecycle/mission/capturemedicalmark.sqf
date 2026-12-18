["lcmed_marked", {missionNamespace setVariable ["lcmed_marked", _this]}] call CBA_fnc_addEventHandler;
["lcmed_stopped", {missionNamespace setVariable ["lcmed_stopped", _this]}] call CBA_fnc_addEventHandler;
private _fnc_mark = {
    params ["_step", "_state"];
    missionNamespace setVariable ["lcmed_marked", []];
    ["mark", objNull, objNull, objNull, -1, _step, _state] call _fnc_send;
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.05;
        private _seen = missionNamespace getVariable ["lcmed_marked", []];
        ((_seen param [0, ""]) isEqualTo _step && {(_seen param [1, ""]) isEqualTo _state}) || {diag_tickTime >= _end}
    };
    (missionNamespace getVariable ["lcmed_marked", []]) param [2, 0]
};
private _fnc_awaitStop = {
    params ["_step"];
    private _end = diag_tickTime + 8;
    waitUntil {
        sleep 0.05;
        private _seen = missionNamespace getVariable ["lcmed_stopped", []];
        ((_seen param [0, ""]) isEqualTo _step) || {diag_tickTime >= _end}
    };
    private _seen = missionNamespace getVariable ["lcmed_stopped", []];
    if ((_seen param [0, ""]) isNotEqualTo _step) exitWith {-1};
    _seen param [1, 0]
};
