diag_log "[LC] samplerStart";
[] spawn {
    waitUntil {sleep 1; !isNil "uksf_telemetry_fnc_captureRing"};
    diag_log "[LC] samplerReady";
    lc_fnc_samplerLogLine = {diag_log format ["[LC] samplerLine %1", _this select 0]};
    lc_fnc_samplerPostResult = {diag_log format ["[LC] samplerResult %1", _this select 0]};
    call compile preprocessFileLineNumbers "sampler-ring.sqf";
};
