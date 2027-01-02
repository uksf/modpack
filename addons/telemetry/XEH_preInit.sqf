#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

GVAR(captureActive) = false;
GVAR(capturePaused) = false;
GVAR(areas) = ["markers", "buildings", "weather", "fps", "status", "turrets", "paths", "control", "medical", "explosives", "objects", "doors", "logistics", "loadouts"];
GVAR(loadoutHandler) = -1;
GVAR(refuels) = createHashMap;
GVAR(refuelHandler) = -1;
GVAR(captureProjectileHandlers) = [];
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

[QGVAR(admit), {call FUNC(clientAdmit)}] call CBA_fnc_addEventHandler;
[QGVAR(extensionMissing), {call FUNC(alertRaise)}] call CBA_fnc_addEventHandler;
[QGVAR(rowsDropped), {
    params ["_producerId", "_source", "_new", "_total"];
    WARNING_4("producer %1 (%2) dropped %3 telemetry rows (%4 in total)",_producerId,_source,_new,_total);
}] call CBA_fnc_addEventHandler;
[QGVAR(alertHint), {call FUNC(alertHint)}] call CBA_fnc_addEventHandler;

GVAR(sealStarted) = false;
GVAR(sealResult) = [];
GVAR(sealUpload) = false;
GVAR(sealFlushUntil) = 0;
GVAR(sealArgs) = [];

if (isServer) then {
    ["telemetry"] call EFUNC(lifecycle,register);
};

[QEGVAR(lifecycle,phase), {
    params ["_phase", "_runId", "_goal", "_deadline"];
    if (isServer) then {
        if (_phase isEqualTo "freeze") then {
            [call FUNC(captureMembers)] call EFUNC(lifecycle,producerFreeze);
        };
        _this call FUNC(lifecyclePhase);
    };
    if (_phase isEqualTo "drain") then {
        [_runId, _goal isEqualTo "shutdown" && {isServer || hasInterface}, _deadline] call FUNC(seal);
    };
}] call CBA_fnc_addEventHandler;

#include "initSettings.inc.sqf"

ADDON = true;
