#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Finishes object saving and collects remaining persistence data into
        the namespace. Publishes to the API only when asked.

    Parameter(s):
        0: Partial save <BOOL> (default: false)
        1: Publish the staged body <BOOL> (default: true)

    Return Value:
        Delivery sequence number of the API save, or 0 when nothing was sent <NUMBER>

    Example:
        [false, false] call uksf_persistence_fnc_finishSaveObjectDataPfh
*/
params [["_partial", false, [false]], ["_publish", true, [true]]];

private _objects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
_objects = _objects select {!(isNil {_x#IDX_OBJ_ID}) && {_x#IDX_OBJ_ID != ""}};

private _remove = [];
[GVAR(persistentObjectsHash), {
    if (isNull _value || {!(alive _value)}) then {
        _remove pushBack _key;
        private _index = _objects findIf {_x#IDX_OBJ_ID == _key};
        if (_index > -1) then {
            _objects deleteAt _index;
        };
    };
}] call CBA_fnc_hashEachPair;

TRACE_1("Removing objects from persistent data, adding to deleted list",_remove);
{GVAR(deletedPersistentObjects) pushBackUnique _x} forEach (_remove select {!(_x in GVAR(abortedObjectIds))});
{[GVAR(persistentObjectsHash), _x] call CBA_fnc_hashRem} forEach _remove;

INFO_1("Number of objects saved: %1",count _objects);
GVAR(dataNamespace) setVariable [QGVAR(deletedObjects), GVAR(deletedPersistentObjects)];
GVAR(dataNamespace) setVariable [QGVAR(objects), _objects];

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

if (!_publish) exitWith {0};
[_partial] call FUNC(saveData)
