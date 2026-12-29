private _reported = [];
isNil {
    uksf_telemetry_droppedReported = 0;
    uksf_telemetry_droppedReportNext = 0;
    [0] call uksf_telemetry_fnc_reportDropped;
    _reported pushBack uksf_telemetry_droppedReported;
    [3] call uksf_telemetry_fnc_reportDropped;
    _reported pushBack uksf_telemetry_droppedReported;
    [5] call uksf_telemetry_fnc_reportDropped;
    _reported pushBack uksf_telemetry_droppedReported;
    uksf_telemetry_droppedReportNext = 0;
    [7] call uksf_telemetry_fnc_reportDropped;
    _reported pushBack uksf_telemetry_droppedReported;
};
_reported
