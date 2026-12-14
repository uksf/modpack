#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Single PFH that processes both persistence markers and the object save queue.
        Each frame processes markers and objects until the frame budget is used.
        Finishes when both markers and queue are empty. Before the capture
        deadline it stages a partial save if work remains.
        Calls the callback with [sequence, callback arguments, partial].

    Parameter(s):
        0: Markers <ARRAY>
        1: Callback <CODE>
        2: Callback arguments <ANY>

    Return Value:
        None

    Example:
        [_markers, {params ["_seq", "_args", "_partial"]}, []] call uksf_persistence_fnc_shutdownSavePfh
*/
#define TYPE_EXCLUDE_LIST ["UK3CB_BAF_1Rnd_60mm_Mo_Shells_spent","UK3CB_BAF_1Rnd_81mm_Mo_Shells_spent","tbd_mortars_105mm_casing_spent","Helper_Base_F"]
#define FRAME_BUDGET 0.003
#define STAGING_MARGIN 5
#define FALLBACK_DEADLINE 60

params ["_markers", "_callback", "_callbackArgs"];

INFO_2("Shutdown save capture started: %1 markers, %2 objects",count _markers,count GVAR(saveObjectQueue));

private _startedAt = diag_tickTime;
private _capAt = _startedAt + FALLBACK_DEADLINE;
if (!isNil QEGVAR(lifecycle,phaseDeadlineAt)) then {
    _capAt = EGVAR(lifecycle,phaseDeadlineAt) - STAGING_MARGIN;
};

[{
    params ["_args", "_idPFH"];
    _args params ["_markers", "_processed", "_startedAt", "_capAt", "_callback", "_callbackArgs"];

    private _frameStart = diag_tickTime;
    private _capReached = _frameStart >= _capAt;
    while {!_capReached && {_markers isNotEqualTo [] || {GVAR(saveObjectQueue) isNotEqualTo []}} && {diag_tickTime - _frameStart < FRAME_BUDGET}} do {
        if (_markers isNotEqualTo []) then {
            private _marker = _markers deleteAt 0;
            if (!isNull _marker) then {
                private _terrainObjects = nearestTerrainObjects [_marker, [], CENTRE_RADIUS, false];
                private _nearObjects = (_marker nearObjects CENTRE_RADIUS) select {
                    private _object = _x;
                    !(_object in GVAR(saveObjectQueue)) && !(_object in _processed) &&
                    {[_object] call FUNC(isPersistable)} &&
                    {[_terrainObjects, {_x == _object}] call EFUNC(common,arrayNone)} &&
                    {[["Building", "AllVehicles", "Thing"], {_object isKindOf _x}] call EFUNC(common,arrayAny)} &&
                    {[["Man", "ThingEffect"], {_object isKindOf _x}] call EFUNC(common,arrayNone)} &&
                    {[TYPE_EXCLUDE_LIST, {_object isKindOf _x}] call EFUNC(common,arrayNone)}
                };
                TRACE_2("Objects around marker",_marker,count _nearObjects);
                GVAR(saveObjectQueue) append _nearObjects;
            };
        };

        if (GVAR(saveObjectQueue) isNotEqualTo []) then {
            private _object = GVAR(saveObjectQueue) deleteAt 0;
            private _id = [_object] call FUNC(persistableId);
            if (isNull (attachedTo _object) && {_id != ""}) then {
                _processed pushBack _object;

                private _objects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
                private _index = _objects findIf {_x#IDX_OBJ_ID == _id};
                if (_index > -1) then {
                    _objects set [_index, [_object] call FUNC(getObjectData)];
                } else {
                    _objects pushBack ([_object] call FUNC(getObjectData));
                };
                GVAR(dataNamespace) setVariable [QGVAR(objects), _objects];
            };
        };
    };

    if (!_capReached && {_markers isNotEqualTo [] || {GVAR(saveObjectQueue) isNotEqualTo []}}) exitWith {};

    [_idPFH] call CBA_fnc_removePerFrameHandler;
    if (missionNamespace getVariable [QGVAR(omitCallback), false]) exitWith {};
    if (_capReached) then {
        WARNING_2("Shutdown save capture cap reached: %1 objects and %2 markers not captured, staging partial save",count GVAR(saveObjectQueue),count _markers);
        GVAR(saveObjectQueue) = [];
    };
    INFO_2("Shutdown save capture finished in %1 s: %2 objects captured",diag_tickTime - _startedAt,count _processed);
    [_capReached, false] call FUNC(finishSaveObjectDataPfh);
    [0, _callbackArgs, _capReached] call _callback;
}, 0, [_markers, [], _startedAt, _capAt, _callback, _callbackArgs]] call CBA_fnc_addPerFrameHandler;
