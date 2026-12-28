con_saved = false;
[{con_saved = true}, {}] call uksf_persistence_fnc_shutdownSave;
[{con_saved}, {
    private _records = (uksf_persistence_dataNamespace getVariable ["uksf_persistence_objects", []]) apply {_x#0};
    diag_log text format ["[CON] saved fence gone %1 record kept %2", isNull con_fence, con_id in _records];
}] call CBA_fnc_waitUntilAndExecute;
true
