GVAR(captureActive) = false;
GVAR(capturePaused) = false;
GVAR(areas) = ["markers", "buildings", "weather", "fps", "status", "turrets", "paths", "control", "medical", "explosives", "objects", "doors", "logistics"];
GVAR(refuels) = createHashMap;
GVAR(refuelHandler) = -1;
GVAR(doorSources) = createHashMap;
GVAR(doorsGeneration) = 0;
GVAR(disabledAreas) = [];
GVAR(areaRecorded) = createHashMap;
GVAR(areasRevision) = 0;
GVAR(statusGeneration) = 0;
GVAR(turretsGeneration) = 0;
GVAR(measuring) = false;
GVAR(costSample) = 0;
GVAR(costs) = createHashMap;
GVAR(runId) = "";
GVAR(nextProducer) = 2;
GVAR(admitted) = createHashMap;
GVAR(admitDone) = false;
GVAR(tokenStored) = false;
GVAR(reportedProducers) = createHashMap;
GVAR(alertedProducers) = [];
GVAR(limitWarned) = [];

[QGVAR(admit), {call FUNC(clientAdmit)}] call CBA_fnc_addEventHandler;
[QGVAR(extensionMissing), {call FUNC(alertRaise)}] call CBA_fnc_addEventHandler;
[QGVAR(alertHint), {call FUNC(alertHint)}] call CBA_fnc_addEventHandler;

GVAR(limitCheckAt) = 0;
