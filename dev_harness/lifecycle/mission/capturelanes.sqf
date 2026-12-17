#define PREFIX lc
#define COMPONENT lanes
#include "\x\cba\addons\main\script_macros_common.hpp"
if (!isServer) exitWith {};
["lc_laneInstant", {
    params ["_role", "_id", "_class", "_local", "_side"];
    INFO_5("[LCLANE] instant %1 %2 %3 %4 %5",_role,_id,_class,_local,_side);
    lc_laneHcDone = true;
}] call CBA_fnc_addEventHandler;
waitUntil {sleep 0.5; (missionNamespace getVariable ["uksf_telemetry_captureActive", false]) && {!isNil "lc_hcOwner"}};
INFO_1("[LCLANE] run %1",uksf_telemetry_runId);
private _vehicle = createVehicle ["B_Truck_01_transport_F", [3200, 3200, 0], [], 0, "CAN_COLLIDE"];
private _vehicleId = netId _vehicle;
private _vehicleLocal = local _vehicle;
private _vehicleSide = str side _vehicle;
_vehicle setDamage 1;
INFO_3("[LCLANE] instant server %1 B_Truck_01_transport_F %2 %3",_vehicleId,_vehicleLocal,_vehicleSide);
[{
    [] spawn {
        waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
        private _group = createGroup west;
        private _unit = _group createUnit ["B_Soldier_SL_F", [3210, 3200, 0], [], 0, "NONE"];
        private _id = netId _unit;
        private _local = local _unit;
        private _side = str side _unit;
        _unit setDamage 1;
        ["lc_laneInstant", ["hc", _id, "B_Soldier_SL_F", _local, _side]] call CBA_fnc_serverEvent;
    };
}] remoteExecCall ["call", lc_hcOwner];
private _deadline = diag_tickTime + 90;
waitUntil {sleep 0.5; (missionNamespace getVariable ["lc_laneHcDone", false]) || {diag_tickTime >= _deadline}};
sleep 3;
INFO("[LCLANE] done");
