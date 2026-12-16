if (!isServer) exitWith {};
uksf_lifecycle_participants pushBack "loadProbe";
["uksf_lifecycle_phase", {
    params ["_phase"];
    if (_phase isNotEqualTo "freeze") exitWith {
        ["uksf_lifecycle_report", ["loadProbe", _phase, "done", ""]] call CBA_fnc_serverEvent;
    };
    [{
        params ["_args", "_id"];
        if (uksf_persistence_cargoPending > 0) exitWith {};
        diag_log text format ["[LCLOAD] drained %1 pending %2 loaded %3", lc_loadCancelNested, uksf_persistence_cargoPending, missionNamespace getVariable ["uksf_persistence_loaded", false]];
        ["uksf_lifecycle_report", ["loadProbe", "freeze", "done", ""]] call CBA_fnc_serverEvent;
        [_id] call CBA_fnc_removePerFrameHandler;
    }, 0] call CBA_fnc_addPerFrameHandler;
}] call CBA_fnc_addEventHandler;
["uksf_persistence_loadingFinished", {
    uksf_persistence_objectLoadDone = false;
    [{
        params ["_args", "_id"];
        if (uksf_persistence_cargoPending > 0) exitWith {};
        [_id] call CBA_fnc_removePerFrameHandler;
        private _boxes = [];
        [uksf_persistence_persistentObjectsHash, {_boxes pushBack _value}] call CBA_fnc_hashEachPair;
        private _box = _boxes param [0, objNull];
        private _cargo = [_box, [], [[[], []], [[], []], [[], []], [[], []]]];
        uksf_persistence_objectLoadDone = true;
        if (lc_loadCancelNested) then {
            _cargo call uksf_persistence_fnc_setObjectCargo;
        } else {
            ["uksf_persistence_setObjectCargo", _cargo] call CBA_fnc_localEvent;
        };
        diag_log text format ["[LCLOAD] cancel box %1 pending %2 loaded %3", typeOf _box, uksf_persistence_cargoPending, missionNamespace getVariable ["uksf_persistence_loaded", false]];
        ["shutdown"] call uksf_lifecycle_fnc_request;
    }, 0] call CBA_fnc_addPerFrameHandler;
}] call CBA_fnc_addEventHandler;
