GVAR(runId) = "";
GVAR(nextProducer) = 2;
GVAR(admitted) = createHashMap;
GVAR(admitState) = createHashMap;
GVAR(admitWatchId) = -1;
GVAR(reportedProducers) = createHashMap;
GVAR(alertedProducers) = [];
GVAR(pendingToken) = [];
GVAR(admitConnected) = false;

[QGVAR(admit), {call FUNC(clientAdmit)}] call CBA_fnc_addEventHandler;
[QGVAR(admitAck), {call FUNC(admitAck)}] call CBA_fnc_addEventHandler;
[QGVAR(extensionMissing), {call FUNC(alertRaise)}] call CBA_fnc_addEventHandler;
[QGVAR(alertHint), {call FUNC(alertHint)}] call CBA_fnc_addEventHandler;
