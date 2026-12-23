params ["_run", "_case", "_payload"];
(missionNamespace getVariable ["uksf_telemetry_captureActive", false])
&& {(missionNamespace getVariable ["uksf_telemetry_producerId", 0]) >= 2}
&& {(missionNamespace getVariable ["uksf_telemetry_runId", ""]) isNotEqualTo ""}
