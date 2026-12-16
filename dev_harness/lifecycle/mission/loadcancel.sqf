if (!isServer) exitWith {};
["uksf_persistence_loadingFinished", {
    private _boxes = [];
    [uksf_persistence_persistentObjectsHash, {_boxes pushBack _value}] call CBA_fnc_hashEachPair;
    private _box = _boxes param [0, objNull];
    ["uksf_persistence_setObjectCargo", [_box, [], [[[], []], [[], []], [[], []], [[], []]]]] call CBA_fnc_localEvent;
    diag_log text format ["[LCLOAD] cancel box %1 pending %2 loaded %3", typeOf _box, uksf_persistence_cargoPending, missionNamespace getVariable ["uksf_persistence_loaded", false]];
    ["shutdown"] call uksf_lifecycle_fnc_request;
}] call CBA_fnc_addEventHandler;
