private _fence = con_fence;
["acex_fortify_objectDeleted", [player, west, _fence]] call CBA_fnc_globalEvent;
deleteVehicle _fence;
true
