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

    Parameter(s):
        0: Callback, called with no arguments once the namespace is staged <CODE>

    Return Value:
        None

    Example:
        [{}] call uksf_persistence_fnc_shutdownSave
*/
#define TYPE_EXCLUDE_LIST ["UK3CB_BAF_1Rnd_60mm_Mo_Shells_spent","UK3CB_BAF_1Rnd_81mm_Mo_Shells_spent","tbd_mortars_105mm_casing_spent","Helper_Base_F"]
#define FRAME_BUDGET 0.003

params ["_callback"];

private _token = diag_tickTime;
GVAR(saveObjectQueue) = [];
GVAR(saveObjectQueueIndex) = 0;
[GVAR(persistentObjectsHash), {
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
    _args params ["_markers", "_objects", "_recordIndex", "_token", "_startedAt", "_callback", "_captured"];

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
    private _savedObjects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
    _savedObjects = _savedObjects select {!(isNil {_x#IDX_OBJ_ID}) && {_x#IDX_OBJ_ID != ""}};

    private _remove = [];
    [GVAR(persistentObjectsHash), {
        if (isNull _value || {!(alive _value)}) then {
            _remove pushBack _key;
            private _index = _savedObjects findIf {_x#IDX_OBJ_ID == _key};
            if (_index > -1) then {
                _savedObjects deleteAt _index;
            };
        };
    }] call CBA_fnc_hashEachPair;

    TRACE_1("Removing objects from persistent data, adding to deleted list",_remove);
    {GVAR(deletedPersistentObjects) pushBackUnique _x} forEach (_remove select {!(_x in GVAR(abortedObjectIds))});
    {[GVAR(persistentObjectsHash), _x] call CBA_fnc_hashRem} forEach _remove;

    INFO_1("Number of objects saved: %1",count _savedObjects);
    GVAR(dataNamespace) setVariable [QGVAR(deletedObjects), GVAR(deletedPersistentObjects)];
    GVAR(dataNamespace) setVariable [QGVAR(objects), _savedObjects];

    private _dateTime = date;
    TRACE_1("Saving date time",_dateTime);
    GVAR(dataNamespace) setVariable [QGVAR(dateTime), _dateTime];
    GVAR(dataNamespace) setVariable [QGVAR(mapMarkers), GVAR(mapMarkers)];

    {
        _x params ["_id", "_function"];

        private _serializerStart = diag_tickTime;
        private _data = [] call _function;
        GVAR(dataNamespace) setVariable [_id, _data];
        INFO_2("Serializer %1 took %2 ms",_id,round ((diag_tickTime - _serializerStart) * 1000));
    } forEach GVAR(serializers);
    call _callback;
}, 0, [_markers, _objects, _recordIndex, _token, diag_tickTime, _callback, 0]] call CBA_fnc_addPerFrameHandler;
