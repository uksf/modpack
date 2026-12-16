GVAR(sealStarted) = false;
GVAR(sealResult) = [];
GVAR(sealUpload) = false;
GVAR(sealFlushUntil) = 0;
GVAR(sealArgs) = [];

[QEGVAR(lifecycle,phase), {
    params ["_phase", "_runId", "_goal", "_deadline"];
    if (isServer) then {
        _this call FUNC(lifecyclePhase);
    };
    if (_phase isEqualTo "drain") then {
        [_runId, _goal isEqualTo "shutdown" && {isServer || hasInterface}, _deadline] call FUNC(seal);
    };
}] call CBA_fnc_addEventHandler;
