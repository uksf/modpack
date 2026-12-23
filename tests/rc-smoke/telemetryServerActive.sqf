params ["_run", "_case", "_payload"];
private _runId = missionNamespace getVariable ["uksf_lifecycle_runId", ""];
private _members = call uksf_telemetry_fnc_captureMembers;
(missionNamespace getVariable ["uksf_telemetry_captureActive", false])
&& {(missionNamespace getVariable ["uksf_telemetry_producerId", 0]) isEqualTo 1}
&& {_runId isNotEqualTo ""}
&& {(missionNamespace getVariable ["uksf_telemetry_runId", ""]) isEqualTo _runId}
&& {(_members findIf {(_x select 0) isEqualTo 2 && {(_x select 1) isEqualTo 1}}) >= 0}
&& {(_members findIf {(_x select 0) > 2 && {(_x select 1) >= 2}}) >= 0}
