#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Captures every persistent object and every object around a persistence
        marker into the saved objects, then finishes the namespace and calls
        the callback. One PFH does the work, each frame until the frame
        budget is used, however many frames that takes. Each object is
        queued once, the queue is consumed in order through a read index,
        and each saved record is found through an ID index.
        The namespace is then finished in steps, one each frame. A step that
        stops on a script error never returns, so the next frame logs it and
        carries on. A serializer that fails keeps the data it saved last time.
        If the callback itself fails, the failure callback is called.

    Parameter(s):
        0: Callback, called with no arguments once the namespace is staged <CODE>
        1: Failure callback, called with no arguments when the callback stopped on a script error <CODE>

    Return Value:
        None

    Example:
        [{}, {}] call uksf_persistence_fnc_shutdownSave
*/
#define TYPE_EXCLUDE_LIST ["UK3CB_BAF_1Rnd_60mm_Mo_Shells_spent","UK3CB_BAF_1Rnd_81mm_Mo_Shells_spent","tbd_mortars_105mm_casing_spent","Helper_Base_F"]
#define FRAME_BUDGET 0.003
#define UNTYPED_ID_LENGTH 37

params ["_callback", ["_failed", {}]];

private _token = diag_tickTime;
GVAR(saveObjectQueue) = [];
GVAR(saveObjectQueueIndex) = 0;
[GVAR(persistentObjectsHash), {
    if (isNull _value) exitWith {};
    _value setVariable [QGVAR(captureToken), _token];
    GVAR(saveObjectQueue) pushBack _value;
}] call CBA_fnc_hashEachPair;

GVAR(persistenceMarkers) = GVAR(persistenceMarkers) - [objNull];
private _markers = +GVAR(persistenceMarkers);

private _objects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
GVAR(dataNamespace) setVariable [QGVAR(objects), _objects];
private _recordIndex = createHashMap;
{
    private _id = _x#IDX_OBJ_ID;
    if (!isNil "_id") then {
        _recordIndex set [_id, _forEachIndex];
    };
} forEach _objects;

INFO_2("Shutdown save capture started: %1 markers, %2 objects",count _markers,count GVAR(saveObjectQueue));

[{
    params ["_args", "_idPFH"];
    _args params ["_markers", "_objects", "_recordIndex", "_token", "_startedAt", "_callback", "_captured", "_failed"];

    private _frameStart = diag_tickTime;
    while {(_markers isNotEqualTo [] || {GVAR(saveObjectQueueIndex) < count GVAR(saveObjectQueue)}) && {diag_tickTime - _frameStart < FRAME_BUDGET}} do {
        if (_markers isNotEqualTo []) then {
            private _marker = _markers deleteAt 0;
            if (!isNull _marker) then {
                private _terrainObjects = nearestTerrainObjects [_marker, [], CENTRE_RADIUS, false];
                private _nearObjects = ((_marker nearObjects CENTRE_RADIUS) - _terrainObjects) select {
                    private _object = _x;
                    (_object getVariable [QGVAR(captureToken), -1]) isNotEqualTo _token &&
                    {[_object] call FUNC(isPersistable)} &&
                    {[["Building", "AllVehicles", "Thing"], {_object isKindOf _x}] call EFUNC(common,arrayAny)} &&
                    {[["Man", "ThingEffect"], {_object isKindOf _x}] call EFUNC(common,arrayNone)} &&
                    {[TYPE_EXCLUDE_LIST, {_object isKindOf _x}] call EFUNC(common,arrayNone)}
                };
                {_x setVariable [QGVAR(captureToken), _token]} forEach _nearObjects;
                TRACE_2("Objects around marker",_marker,count _nearObjects);
                GVAR(saveObjectQueue) append _nearObjects;
            };
        };

        if (GVAR(saveObjectQueueIndex) < count GVAR(saveObjectQueue)) then {
            private _object = GVAR(saveObjectQueue) select GVAR(saveObjectQueueIndex);
            GVAR(saveObjectQueueIndex) = GVAR(saveObjectQueueIndex) + 1;
            private _id = [_object] call FUNC(persistableId);
            if (isNull (attachedTo _object) && {_id != ""}) then {
                _captured = _captured + 1;
                private _data = [_object] call FUNC(getObjectData);
                private _index = _recordIndex getOrDefault [_id, -1];
                if (_index > -1) then {
                    _objects set [_index, _data];
                } else {
                    _recordIndex set [_id, _objects pushBack _data];
                };
            };
        };
    };

    _args set [6, _captured];
    if (_markers isNotEqualTo [] || {GVAR(saveObjectQueueIndex) < count GVAR(saveObjectQueue)}) exitWith {};

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    GVAR(saveObjectQueue) = [];
    GVAR(saveObjectQueueIndex) = 0;
    INFO_2("Shutdown save capture finished in %1 s: %2 objects captured",diag_tickTime - _startedAt,_captured);

    private _steps = [["objects", {
        params ["_token"];

        private _savedObjects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
        private _remove = [];
        private _gone = [];
        [GVAR(persistentObjectsHash), {
            if (isNull _value || {!(alive _value)}) exitWith {
                _gone pushBack _key;
                _remove pushBack _key;
            };
            if ([_value, _token] call FUNC(isSavedAsCargo)) then {
                _remove pushBack _key;
            };
        }] call CBA_fnc_hashEachPair;
        _savedObjects = _savedObjects select {!(isNil {_x#IDX_OBJ_ID}) && {_x#IDX_OBJ_ID != ""} && {!(_x#IDX_OBJ_ID in _remove)}};

        TRACE_1("Removing objects from persistent data, adding to deleted list",_remove);
        GVAR(deletedPersistentObjects) = GVAR(deletedPersistentObjects) select {_x select [0, 1] != "_" || {count _x != UNTYPED_ID_LENGTH}};
        GVAR(deletedPersistentObjects) = GVAR(deletedPersistentObjects) - (_savedObjects apply {_x#IDX_OBJ_ID});
        {GVAR(deletedPersistentObjects) pushBackUnique _x} forEach (_remove select {!(_x in GVAR(abortedObjectIds))});
        {[GVAR(persistentObjectsHash), _x] call CBA_fnc_hashRem} forEach _gone;

        INFO_1("Number of objects saved: %1",count _savedObjects);
        GVAR(dataNamespace) setVariable [QGVAR(deletedObjects), GVAR(deletedPersistentObjects)];
        GVAR(dataNamespace) setVariable [QGVAR(objects), _savedObjects];

        private _dateTime = date;
        TRACE_1("Saving date time",_dateTime);
        GVAR(dataNamespace) setVariable [QGVAR(dateTime), _dateTime];
        GVAR(dataNamespace) setVariable [QGVAR(mapMarkers), GVAR(mapMarkers)];
    }, [_token]]];
    {
        _x params ["_id", "_function"];
        _steps pushBack [_id, {
            params ["_id", "_function"];
            private _data = [] call _function;
            GVAR(dataNamespace) setVariable [_id, _data];
        }, [_id, _function]];
    } forEach GVAR(serializers);
    _steps pushBack ["callback", _callback, []];

    [{
        params ["_args", "_idPFH"];
        _args params ["_steps", "_running", "_failed"];

        if (_running != "") then {
            ERROR_1("Shutdown save step %1 stopped on a script error",_running);
            _args set [1, ""];
        };
        if (_steps isEqualTo []) exitWith {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
            if (_running == "callback") then _failed;
        };

        (_steps deleteAt 0) params ["_name", "_code", "_codeArgs"];
        _args set [1, _name];
        private _stepStart = diag_tickTime;
        _codeArgs call _code;
        _args set [1, ""];
        INFO_2("Shutdown save step %1 took %2 ms",_name,round ((diag_tickTime - _stepStart) * 1000));
    }, 0, [_steps, "", _failed]] call CBA_fnc_addPerFrameHandler;
}, 0, [_markers, _objects, _recordIndex, _token, diag_tickTime, _callback, 0, _failed]] call CBA_fnc_addPerFrameHandler;
