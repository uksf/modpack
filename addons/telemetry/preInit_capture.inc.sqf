GVAR(captureActive) = false;
GVAR(runId) = "";
GVAR(nextProducer) = 2;
GVAR(admitted) = createHashMap;
GVAR(departed) = [];
GVAR(admitDone) = false;
GVAR(tokenStored) = false;
GVAR(reportedProducers) = createHashMap;
GVAR(alertedProducers) = [];
GVAR(limitWarned) = [];

[QGVAR(admit), {call FUNC(clientAdmit)}] call CBA_fnc_addEventHandler;
[QGVAR(extensionMissing), {call FUNC(alertRaise)}] call CBA_fnc_addEventHandler;
[QGVAR(alertHint), {call FUNC(alertHint)}] call CBA_fnc_addEventHandler;

GVAR(limitCheckAt) = 0;
