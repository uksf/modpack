private _fence = createVehicle ["Land_BagFence_Round_F", [3050, 3000, 0], [], 0, "NONE"];
["acex_fortify_objectPlaced", [objNull, west, _fence]] call CBA_fnc_localEvent;
con_id = _fence getVariable ["uksf_persistence_persistenceID", ""];
con_fence = _fence;
publicVariable "con_fence";
private _objects = uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []];
_objects pushBack ([_fence, con_id] call uksf_persistence_fnc_getObjectData);
uksf_persistence_dataNamespace setVariable ["uksf_persistence_objects", _objects];
["acex_fortify_objectDeleted", {
    params ["", "", "_object"];
    diag_log text format ["[CON] deleted event sees a live object: %1", !isNull _object];
}] call CBA_fnc_addEventHandler;
con_id != ""
