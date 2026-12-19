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
