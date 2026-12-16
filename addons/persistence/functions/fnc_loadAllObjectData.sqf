#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Loads all saved object data over a number of frames to ease loading.
        Stops when the lifecycle generation differs from the one the load started in.

    Parameter(s):
        0: Objects to load, empty loads all saved objects <ARRAY>
        1: Retry count <NUMBER>
        2: Lifecycle generation the load started in <NUMBER>

    Return Value:
        None

    Example:
        [_objects, _retry, _generation] call uksf_persistence_fnc_loadAllObjectData
*/
#define MAX_ABORTED_RETRIES 3

params [["_objects", []], ["_retry", 0], ["_generation", 0]];

if (_retry >= MAX_ABORTED_RETRIES) exitWith {
    INFO_1("Max retries reached with %1 aborted objects left unloaded",count _objects);
    if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
    {
        _x set [IDX_OBJ_FAILEDLASTLOAD, true];
    } forEach _objects;
    GVAR(objectLoadDone) = true;
    [QGVAR(loadingFinished), []] call CBA_fnc_localEvent;
    call FUNC(loadReady);
};

if (_objects isEqualTo []) then {
    _objects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
    INFO_1("Number of objects loaded from namespace: %1",count _objects);
    _objects = _objects select {!(isNil {_x#IDX_OBJ_ID}) && {_x#IDX_OBJ_ID != ""}};
    INFO_1("Number of objects to load: %1",count _objects);
};

if (_objects isEqualTo []) exitWith {
    GVAR(objectLoadDone) = true;
    [QGVAR(loadingFinished), []] call CBA_fnc_localEvent;
    call FUNC(loadReady);
};

private _count = count _objects;
_objects = _objects apply {[(_x#IDX_OBJ_POSITION)#2, _x]};
_objects sort true;
_objects = _objects apply {_x#1};
INFO_4("Objects sorted by ASL height, lowest: %1 at %2, highest: %3 at %4",(_objects#0)#IDX_OBJ_ID,(_objects#0)#IDX_OBJ_POSITION,(_objects#(_count - 1))#IDX_OBJ_ID,(_objects#(_count - 1))#IDX_OBJ_POSITION);

[{
    params ["_args", "_idPFH"];
    _args params ["_objects", "_count", "_index", "_lastLoad", "_retry", "_generation"];

    if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };

    if (_index >= _count) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        publicVariable QGVAR(abortedObjectIds);

        if (GVAR(pendingAbortedRemovals) isNotEqualTo []) then {
            private _allObjects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
            {
                private _id = _x;
                private _foundIndex = _allObjects findIf {_x#IDX_OBJ_ID == _id};
                if (_foundIndex == -1) then {
                    WARNING_1("Failed to flush deferred removal for ID '%1', not found in saved objects",_id);
                } else {
                    TRACE_1("Unmarking object as persistent (deferred)",_id);
                    GVAR(unmarkedObjectIds) pushBack _id;
                    _allObjects deleteAt _foundIndex;
                };
            } forEach GVAR(pendingAbortedRemovals);
            GVAR(pendingAbortedRemovals) = [];
            publicVariable QGVAR(unmarkedObjectIds);
            GVAR(dataNamespace) setVariable [QGVAR(objects), _allObjects];
            call FUNC(saveData);
        };

        if (GVAR(abortedObjectIds) isNotEqualTo []) then {
            private _abortedObjects = ((GVAR(dataNamespace) getVariable [QGVAR(objects), []]) select {_x#0 in GVAR(abortedObjectIds)});
            if (_abortedObjects isEqualTo []) exitWith {
                GVAR(objectLoadDone) = true;
                [QGVAR(loadingFinished), []] call CBA_fnc_localEvent;
                call FUNC(loadReady);
            };

            INFO_1("Retrying %1 aborted objects in 5 seconds",count _abortedObjects);
            [{
                params ["_objects", "_retry", "_generation"];
                if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
                [_objects, _retry, _generation] call FUNC(loadAllObjectData);
            }, [_abortedObjects, _retry + 1, _generation], 5] call CBA_fnc_waitAndExecute;
        } else {
            GVAR(objectLoadDone) = true;
            [QGVAR(loadingFinished), []] call CBA_fnc_localEvent;
            call FUNC(loadReady);
        };
    };

    if (diag_fps < 20 && _lastLoad > CBA_missionTime) exitWith {
        INFO_1("FPS is too low, won't load any objects this frame (%1)",diag_fps);
    };

    INFO_3("Running load for %1/%2. FPS: %3",_index + 1,_count,diag_fps);
    [_objects#_index] call FUNC(loadObjectData);

    _args set [2, _index + 1];
    _args set [3, CBA_missionTime + 0.5];
}, 0, [_objects, _count, 0, 0, _retry, _generation]] call CBA_fnc_addPerFrameHandler;
