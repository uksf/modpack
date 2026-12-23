#define PREFIX lcobjects
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
if (hasInterface) exitWith {
    player assignTeam "RED";
    private _buildings = nearestObjects [[3600, 12900, 0], ["House"], 400];
    private _source = "";
    private _index = _buildings findIf {
        private _building = _x;
        _source = ["Door_1_source", "Door_1_sound_source"] param [["Door_1_source", "Door_1_sound_source"] findIf {isClass (configOf _building >> "AnimationSources" >> _x)}, ""];
        _source != "" && {(_building animationSourcePhase _source) < 0.5}
    };
    if (_index < 0) exitWith {["lcobjects_door", [clientOwner, "none", count _buildings]] call CBA_fnc_serverEvent};
    private _building = _buildings select _index;
    private _spot = _building getPos [10, 0];
    _spot set [2, 0];
    player allowDamage false;
    player setPosATL _spot;
    sleep 3;
    _building animateSource [_source, 1, true];
    sleep 3;
    _building animateSource [_source, 0, true];
    sleep 3;
    ["lcobjects_door", [clientOwner, netId _building, typeOf _building]] call CBA_fnc_serverEvent;
};
if (!isServer) exitWith {};
["lcobjects_door", {
    params ["_owner", "_id", ["_class", ""]];
    INFO_3("[LCOBJECTS] door %1 %2 %3",_owner,_id,_class);
}] call CBA_fnc_addEventHandler;
INFO_1("[LCOBJECTS] run %1",uksf_telemetry_runId);
private _switch = missionNamespace getVariable ["uksf_telemetry_fnc_setArea", {false}];
private _crate = createVehicle ["Box_NATO_Ammo_F", [14600, 16800, 0], [], 0, "CAN_COLLIDE"];
private _thing = createVehicle ["Land_CanisterFuel_F", [14605, 16800, 0], [], 0, "CAN_COLLIDE"];
private _listed = _crate in vehicles;
INFO_4("[LCOBJECTS] ids crate=%1 thing=%2 thingClass=%3 listed=%4",netId _crate,netId _thing,typeOf _thing,_listed);
sleep 4;
_crate setPosATL [14610, 16800, 0];
INFO("[LCOBJECTS] moved first");
sleep 4;
["objects", false] call _switch;
sleep 2;
_crate setPosATL [14620, 16800, 0];
INFO("[LCOBJECTS] moved while off");
sleep 4;
["objects", true] call _switch;
sleep 4;
_crate setPosATL [14630, 16800, 0];
INFO("[LCOBJECTS] moved after on");
sleep 4;
_crate setDamage 1;
INFO_1("[LCOBJECTS] destroyed alive=%1",alive _crate);
sleep 15;
INFO("[LCOBJECTS] done");
