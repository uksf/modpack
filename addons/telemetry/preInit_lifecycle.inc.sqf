GVAR(sealStarted) = false;

[QGVAR(sealRequest), {call FUNC(seal)}] call CBA_fnc_addEventHandler;

[QEGVAR(lifecycle,phase), {
    params ["_phase", "_runId", "_goal", "_deadline", "_hold"];
    if (_phase isEqualTo "drain") then {
        GVAR(phaseHold) = _hold;
        if (_goal isEqualTo "shutdown") then {
            GVAR(flushUntil) = diag_tickTime + _deadline;
        };
    };
    if (isServer) then {
        _this call FUNC(lifecyclePhase);
    };
}] call CBA_fnc_addEventHandler;

if (isServer) then {
    ["telemetry"] call EFUNC(lifecycle,register);
    [QGVAR(sealResult), {_this call FUNC(lifecycleSeal)}] call CBA_fnc_addEventHandler;
};
