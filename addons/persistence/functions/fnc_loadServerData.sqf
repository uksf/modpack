#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Orchestrates server-side data loading after initialisation.
        Snapshots registered custom data for API proofing, sets mission objects,
        removes deleted objects, then loads all persistent data.
        Deferred load steps stop when the lifecycle generation has changed.
        Mission objects without an Eden persistence ID are excluded from saving,
        so a later save never gives them an ID and a reload never duplicates them.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_persistence_fnc_loadServerData
*/

if (!isNil QGVAR(profileSnapshot)) then {
    {
        _x params ["_id"];
        GVAR(profileSnapshot) set [_id, +(GVAR(dataNamespace) getVariable [_id, []])];
    } forEach GVAR(serializers);
};

GVAR(missionObjects) = +EGVAR(common,missionObjectsMinusUnits);
TRACE_1("Mission objects",GVAR(missionObjects));
{
    if (_x getVariable [QGVAR(persistenceID), ""] == "") then {
        _x setVariable [QGVAR(excluded), true];
        _x setVariable [QGVAR(startPosition), getPosASL _x];
    };
} forEach GVAR(missionObjects);

[{
    params ["_generation"];
    if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
    {
        private _id = _x;
        if ([GVAR(persistentObjectsHash), _id] call CBA_fnc_hashHasKey) then {
            private _object = [GVAR(persistentObjectsHash), _id] call CBA_fnc_hashGet;
            TRACE_2("Removing deleted mission object",_id,_object);
            deleteVehicle _object;
            [GVAR(persistentObjectsHash), _id] call CBA_fnc_hashRem;
        };
    } forEach (GVAR(dataNamespace) getVariable [QGVAR(deletedObjects), []]);
    {
        _x params ["_id", "_function"];
        private _data = GVAR(dataNamespace) getVariable [_id, []];
        [_data] call _function;
    } forEach GVAR(deserializers);
    [{
        params ["_generation"];
        if (missionNamespace getVariable [QEGVAR(lifecycle,generation), 0] isNotEqualTo _generation) exitWith {};
        [[], 0, _generation] call FUNC(loadAllObjectData);
    }, [_generation]] call CBA_fnc_execNextFrame;
}, [missionNamespace getVariable [QEGVAR(lifecycle,generation), 0]]] call CBA_fnc_execNextFrame;
