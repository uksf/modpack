GVAR(sealStarted) = false;

[QEGVAR(lifecycle,phase), {
    params ["_phase", "_runId", "_goal", "_deadline"];
    if (isServer) then {
        _this call FUNC(lifecyclePhase);
    };
    if (_phase isEqualTo "drain") then {
        [_runId, _goal isEqualTo "shutdown", _deadline] call FUNC(seal);
    };
}] call CBA_fnc_addEventHandler;
