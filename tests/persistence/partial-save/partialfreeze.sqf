#define PREFIX lc
#define COMPONENT harness
#include "\x\cba\addons\main\script_macros_common.hpp"
lc_fnc_partialPair = {
    private _queue = missionNamespace getVariable ["uksf_persistence_saveObjectQueue", []];
    private _next = missionNamespace getVariable ["uksf_persistence_saveObjectQueueIndex", 0];
    private _reached = (_queue select [0, _next]) findIf {typeOf _x isEqualTo "Box_NATO_Ammo_F"};
    private _unreached = (_queue select [_next]) findIf {typeOf _x isEqualTo "Box_NATO_Ammo_F"};
    if (_reached < 0 || {_unreached < 0}) exitWith {[]};
    [_queue select _reached, _queue select (_next + _unreached)]
};
lc_fnc_stillQueued = {
    params ["_object"];
    private _queue = missionNamespace getVariable ["uksf_persistence_saveObjectQueue", []];
    (_queue find _object) >= (missionNamespace getVariable ["uksf_persistence_saveObjectQueueIndex", 0])
};
[{(missionNamespace getVariable ["lc_loadedCount", 0]) > 0 && {(missionNamespace getVariable ["uksf_lifecycle_phase", ""]) isEqualTo "capture"} && {(call lc_fnc_partialPair) isNotEqualTo []}}, {
    private _pair = call lc_fnc_partialPair;
    ["partialIds", str (_pair apply {_x getVariable ["uksf_persistence_persistenceID", ""]})] call lc_fnc_log;
    [(uksf_lifecycle_phaseDeadlineAt + 1 - diag_tickTime) max 0] call lc_fnc_freeze;
    (["capturePastDeadline", format ["%1 %2 %3 %4", (diag_tickTime - uksf_lifecycle_phaseDeadlineAt) toFixed 3, uksf_lifecycle_phase, missionNamespace getVariable ["uksf_persistence_capturing", false], [_pair select 1] call lc_fnc_stillQueued]]) call lc_fnc_log;
}] call CBA_fnc_waitUntilAndExecute;
