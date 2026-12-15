diag_log "[LC] samplerStart";
[] spawn {
    waitUntil {sleep 1; !isNil "uksf_telemetry_fnc_captureRing"};
    diag_log "[LC] samplerReady";
    uksf_dev_fnc_logLine = {diag_log format ["[LC] samplerLine %1", _this select 0]};
    uksf_dev_fnc_postResult = {diag_log format ["[LC] samplerResult %1", _this select 0]};
    call compile preprocessFileLineNumbers "sampler-ring.sqf";
};
