params ["_run", "_case", "_payload"];
(isClass (configFile >> "CfgPatches" >> "uksf_main"))
&& {missionNamespace getVariable ["uksf_lifecycle", false]}
&& {(missionNamespace getVariable ["uksf_lifecycle_runId", ""]) isNotEqualTo ""}
&& {(missionNamespace getVariable ["uksf_lifecycle_phase", "unset"]) isEqualTo ""}
&& {!(missionNamespace getVariable ["uksf_lifecycle_locked", true])}
&& {missionNamespace getVariable ["uksf_persistence_loaded", false]}
