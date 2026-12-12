GVAR(sealStarted) = false;

[QGVAR(sealRequest), {call FUNC(seal)}] call CBA_fnc_addEventHandler;

[QEGVAR(persistence,missionTransitionStarted), {
    if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
    call FUNC(captureFlush);
    "uksf" callExtension ["telemetryRotate", []];
}] call CBA_fnc_addEventHandler;

if (isServer) then {
    [QGVAR(sealResult), {
        params ["_producerId", "_sealStatus", "_flushState", "_dropped"];
        diag_log format ["[UKSF telemetry] producer %1 seal=%2 flush=%3 dropped=%4", _producerId, _sealStatus, _flushState, _dropped];
    }] call CBA_fnc_addEventHandler;

    [QEGVAR(persistence,shutdownStarted), {
        [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
    }] call CBA_fnc_addEventHandler;

    [QEGVAR(api,missionEnding), {
        [QGVAR(sealRequest)] call CBA_fnc_globalEvent;
    }] call CBA_fnc_addEventHandler;
};
