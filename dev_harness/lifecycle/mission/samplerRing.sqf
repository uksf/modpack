#define PREFIX lc
#define COMPONENT sampler
#include "\x\cba\addons\main\script_macros_common.hpp"
[] spawn {
    waitUntil {sleep 1; !isNil "uksf_telemetry_fnc_captureRing"};
    lc_fnc_samplerLogLine = {INFO_1("[LC] samplerLine %1",_this select 0)};
    lc_fnc_samplerPostResult = {INFO_1("[LC] samplerResult %1",_this select 0)};
    call compile preprocessFileLineNumbers "sampler-ring.sqf";
};
