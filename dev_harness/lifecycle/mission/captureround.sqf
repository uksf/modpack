#define PREFIX lcround
#define COMPONENT capture
#include "\x\cba\addons\main\script_macros_common.hpp"

if (hasInterface) exitWith {
    waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
    private _phase = missionNamespace getVariable ["lc_roundJoin", ""];
    private _deadline = diag_tickTime + 90;
    private _recorded = {
        private _areas = missionNamespace getVariable ["uksf_telemetry_areaRecorded", createHashMap];
        [(_areas getOrDefault ["medical", -1]), (_areas getOrDefault ["logistics", -1])]
    };
    private _handlers = {
        private _optional = missionNamespace getVariable ["uksf_telemetry_optionalHandlers", createHashMap];
        (count (_optional getOrDefault ["medical", []])) + (count (_optional getOrDefault ["logistics", []]))
    };
    if (_phase isEqualTo "hold") then {
        waitUntil {sleep 0.2; ((call _recorded) select 0) isEqualTo 1 || {diag_tickTime > _deadline}};
        private _states = call _recorded;
        private _installed = call _handlers;
        call uksf_telemetry_fnc_captureStop;
        "uksf" callExtension ["telemetrySeal", []];
        missionNamespace setVariable ["lc_roundHeld", true, true];
        private _summary = str [_states select 0, _states select 1, _installed];
        INFO_1("sealed-hold %1",_summary);
    };
    if (_phase isEqualTo "resume") then {
        waitUntil {sleep 0.2; ((call _recorded) select 1) isEqualTo 1 || {diag_tickTime > _deadline}};
        waitUntil {sleep 0.2; !(missionNamespace getVariable ["uksf_telemetry_capturePaused", true]) || {diag_tickTime > _deadline}};
        sleep 2;
        private _states = call _recorded;
        private _summary = str [_states select 0, _states select 1, call _handlers];
        INFO_1("resume-seen %1",_summary);
        missionNamespace setVariable ["lc_roundResumed", true, true];
    };
};

if (!isServer) exitWith {};
waitUntil {sleep 0.2; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
private _runId = uksf_telemetry_runId;
INFO_1("run %1",_runId);

private _fnc_flag = {
    params ["_object", "_event"];
    if (isNull _object) exitWith {0};
    parseNumber ((_object getEventHandlerInfo [_event, 0]) select 0)
};
private _mlrs = createVehicle ["B_MBT_01_mlrs_F", [14720, 16800, 0], [], 0, "NONE"];
createVehicleCrew _mlrs;
_mlrs addEventHandler ["Fired", {
    params ["", "", "", "", "", "", "_projectile"];
    missionNamespace setVariable ["lc_roundShot", _projectile];
}];
private _magazine = "12Rnd_230mm_rockets";
if !(_magazine in magazines _mlrs) then {_magazine = (magazines _mlrs) param [0, ""]};
if (_magazine isNotEqualTo "") then {_mlrs doArtilleryFire [[16720, 18800, 0], _magazine, 1]};
private _shotDeadline = diag_tickTime + 20;
waitUntil {sleep 0.2; !isNull (missionNamespace getVariable ["lc_roundShot", objNull]) || {diag_tickTime > _shotDeadline}};
private _shot = missionNamespace getVariable ["lc_roundShot", objNull];
if (!isNull _shot && {isNil {_shot getVariable "uksf_telemetry_shotSeq"}}) then {[_shot, 9, typeOf _shot] call uksf_telemetry_fnc_eventProjectile};
lc_roundChildren = [];
if (!isNull _shot) then {
    _shot addEventHandler ["SubmunitionCreated", {
        params ["", "_child"];
        private _handlers = parseNumber ((_child getEventHandlerInfo ["HitPart", 0]) select 0) + parseNumber ((_child getEventHandlerInfo ["SubmunitionCreated", 0]) select 0);
        lc_roundChildren pushBack [_child, _handlers, parseNumber !isNil {_child getVariable "uksf_telemetry_shotSeq"}];
    }];
};
private _probe = createVehicle ["SmokeShell", [14600, 16800, 0], [], 0, "CAN_COLLIDE"];
[_probe, 1, "SmokeShell"] call uksf_telemetry_fnc_eventProjectile;
private _hitBefore = [_probe, "HitPart"] call _fnc_flag;
private _boomBefore = [_probe, "HitExplosion"] call _fnc_flag;
private _subBefore = [_probe, "SubmunitionCreated"] call _fnc_flag;
["paths", false] call uksf_telemetry_fnc_setArea;
private _hitPaths = [_probe, "HitPart"] call _fnc_flag;
private _pathsCleared = count uksf_telemetry_captureProjectiles;
["paths", true] call uksf_telemetry_fnc_setArea;
["uksf_telemetry_enabled", false, 0, "server", true] call CBA_settings_fnc_set;
private _pauseDeadline = diag_tickTime + 5;
waitUntil {sleep 0.05; uksf_telemetry_capturePaused || {diag_tickTime > _pauseDeadline}};
private _hitPause = [_probe, "HitPart"] call _fnc_flag;
private _boomPause = [_probe, "HitExplosion"] call _fnc_flag;
private _subPause = [_probe, "SubmunitionCreated"] call _fnc_flag;
private _childClass = "";
if (!isNull _shot) then {_childClass = getText (configFile >> "CfgAmmo" >> typeOf _shot >> "submunitionAmmo")};
private _childDeadline = diag_tickTime + 25;
waitUntil {sleep 0.25; lc_roundChildren isNotEqualTo [] || {diag_tickTime > _childDeadline}};
private _children = lc_roundChildren apply {_x select 0};
private _childHandlers = 0;
private _childSeq = 0;
{
    _childHandlers = _childHandlers + (_x select 1);
    _childSeq = _childSeq + (_x select 2);
} forEach lc_roundChildren;
["uksf_telemetry_enabled", true, 0, "server", true] call CBA_settings_fnc_set;
private _resumeDeadline = diag_tickTime + 5;
waitUntil {sleep 0.05; !uksf_telemetry_capturePaused || {diag_tickTime > _resumeDeadline}};
private _pathAfter = uksf_telemetry_captureProjectiles findIf {(_x select 0) in _children};
private _projectileSummary = str [_hitBefore, _boomBefore, _subBefore, _hitPaths, _pathsCleared, _hitPause, _boomPause, _subPause, count _children, _childHandlers, _childSeq, _pathAfter, _childClass];
INFO_1("projectile %1",_projectileSummary);
deleteVehicle _probe;
{deleteVehicle _x} forEach crew _mlrs;
deleteVehicle _mlrs;

private _origin = [15100, 17000, 0];
private _fnc_capacity = {
    params ["_sink"];
    private _capacity = getNumber (configOf _sink >> "ace_refuel_fuelCapacity");
    if (_capacity == 0) then {_capacity = getNumber (configOf _sink >> "fuelCapacity")};
    _capacity
};
private _fnc_global = {
    params ["_enabled"];
    ["uksf_telemetry_enabled", _enabled, 0, "server", true] call CBA_settings_fnc_set;
    private _end = diag_tickTime + 5;
    waitUntil {sleep 0.05; uksf_telemetry_capturePaused isEqualTo (!_enabled) || {diag_tickTime > _end}};
};
private _fnc_interval = {
    params ["_name", "_container", "_global", ["_idle", false]];
    private _names = ["pause-tank", "pause-can", "area-tank", "area-can", "idle-pause-tank", "idle-pause-can", "idle-area-tank", "idle-area-can"];
    private _position = _origin vectorAdd [0, 40 * (_names find _name), 0];
    private _sink = createVehicle [["C_Offroad_01_F", "Land_CanisterFuel_F"] select _container, _position, [], 0, "CAN_COLLIDE"];
    private _source = createVehicle ["B_Truck_01_fuel_F", _position vectorAdd [8, 0, 0], [], 0, "CAN_COLLIDE"];
    private _nozzle = createVehicle ["ace_refuel_fuelNozzle", _position vectorAdd [4, 0, 0], [], 0, "CAN_COLLIDE"];
    _nozzle setVariable ["ace_refuel_isConnected", true, true];
    _nozzle setVariable ["ace_refuel_isRefueling", true, true];
    _nozzle setVariable ["ace_refuel_sink", _sink, true];
    private _capacity = [_sink] call _fnc_capacity;
    if (_container) then {
        _sink setVariable ["ace_refuel_currentFuelCargo", 10, true];
    } else {
        _sink setFuel 0;
        _nozzle setVariable ["ace_refuel_tempFuel", 0];
    };
    ["ace_refuel_started", [_source, _sink, _nozzle, objNull]] call CBA_fnc_localEvent;
    if (_container) then {
        _sink setVariable ["ace_refuel_currentFuelCargo", 14, true];
    } else {
        _nozzle setVariable ["ace_refuel_tempFuel", 4 / _capacity];
        _sink setFuel (4 / _capacity);
    };
    [_source, _sink, 0, _container, _nozzle] call uksf_telemetry_fnc_captureRefuel;
    private _handlerBefore = uksf_telemetry_refuelHandler;
    if (_idle) then {
        _nozzle setVariable ["ace_refuel_isRefueling", false, true];
        _nozzle setVariable ["ace_refuel_isConnected", false, true];
    };
    if (_global) then {[false] call _fnc_global} else {["logistics", false] call uksf_telemetry_fnc_setArea};
    private _handlerAfter = uksf_telemetry_refuelHandler;
    if (_container) then {
        _sink setVariable ["ace_refuel_currentFuelCargo", 17, true];
    } else {
        _nozzle setVariable ["ace_refuel_tempFuel", 7 / _capacity];
        _sink setFuel (7 / _capacity);
    };
    if (_global) then {[true] call _fnc_global} else {["logistics", true] call uksf_telemetry_fnc_setArea};
    if (_container) then {
        _sink setVariable ["ace_refuel_currentFuelCargo", 18, true];
    } else {
        _nozzle setVariable ["ace_refuel_tempFuel", 8 / _capacity];
        _sink setFuel (8 / _capacity);
    };
    if (_idle) then {
        _nozzle setVariable ["ace_refuel_isConnected", true, true];
        _nozzle setVariable ["ace_refuel_isRefueling", true, true];
    };
    [_source, _sink, [0, 1] select _idle, _container, _nozzle] call uksf_telemetry_fnc_captureRefuel;
    private _handlerPost = uksf_telemetry_refuelHandler;
    [0] call uksf_telemetry_fnc_captureRefuelEnd;
    private _area = ["logistics", "all"] select _global;
    private _summary = str [netId _sink, 4, 1, 3, _handlerBefore, _handlerAfter, _handlerPost, _area, [0, 1] select _idle];
    INFO_2("case %1 %2",_name,_summary);
    deleteVehicle _nozzle;
    deleteVehicle _sink;
    deleteVehicle _source;
};
["pause-tank", false, true] call _fnc_interval;
["pause-can", true, true] call _fnc_interval;
["area-tank", false, false] call _fnc_interval;
["area-can", true, false] call _fnc_interval;
["idle-pause-tank", false, true, true] call _fnc_interval;
["idle-pause-can", true, true, true] call _fnc_interval;
["idle-area-tank", false, false, true] call _fnc_interval;
["idle-area-can", true, false, true] call _fnc_interval;

private _present = (call uksf_telemetry_fnc_captureMembers) apply {_x select 1};
private _fnc_players = {
    (call uksf_telemetry_fnc_captureMembers) select {!((_x select 1) in _present)}
};
{[_x, false] call uksf_telemetry_fnc_setArea} forEach ["medical", "logistics"];
missionNamespace setVariable ["lc_roundJoin", "hold", true];
[false] call _fnc_global;
INFO("await-join-1");
private _joinDeadline = diag_tickTime + 180;
waitUntil {sleep 0.5; (call _fnc_players) isNotEqualTo [] || {diag_tickTime > _joinDeadline}};
private _holdId = (call _fnc_players) param [0, [-1, -1]];
["medical", true] call uksf_telemetry_fnc_setArea;
private _heldDeadline = diag_tickTime + 60;
waitUntil {sleep 0.5; missionNamespace getVariable ["lc_roundHeld", false] || {diag_tickTime > _heldDeadline}};
["medical", false] call uksf_telemetry_fnc_setArea;
missionNamespace setVariable ["lc_roundJoin", "resume", true];
private _joinSummary = str [_holdId select 1];
INFO_2("join1 %1 %2",_runId,_joinSummary);
INFO("await-join-2");
private _secondDeadline = diag_tickTime + 180;
waitUntil {
    sleep 0.5;
    ((call _fnc_players) findIf {(_x select 1) isNotEqualTo (_holdId select 1)}) >= 0 || {diag_tickTime > _secondDeadline}
};
private _resumeId = ((call _fnc_players) select {(_x select 1) isNotEqualTo (_holdId select 1)}) param [0, [-1, -1]];
["logistics", true] call uksf_telemetry_fnc_setArea;
["medical", true] call uksf_telemetry_fnc_setArea;
private _resumeDeadline = diag_tickTime + 60;
waitUntil {sleep 0.5; (uksf_telemetry_areaRecorded getOrDefault ["logistics", -1]) isEqualTo 1 || {diag_tickTime > _resumeDeadline}};
[true] call _fnc_global;
waitUntil {sleep 0.5; missionNamespace getVariable ["lc_roundResumed", false] || {diag_tickTime > _resumeDeadline}};
private _resumeSummary = str [_resumeId select 1];
INFO_2("join2 %1 %2",_runId,_resumeSummary);
INFO("done");
