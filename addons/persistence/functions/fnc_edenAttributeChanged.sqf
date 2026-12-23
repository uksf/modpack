#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Handles 3den events for setting persistence ID

    Parameter(s):
        0: Object <OBJECT>
        1: Persistent (Optional) <BOOLEAN>
        2: Delete (Optional) <BOOLEAN>

    Return Value:
        ID <STRING>

    Example:
        [_object, _persistent, _delete] call uksf_persistence_fnc_edenAttributeChanged
*/
if !(is3DEN) exitWith {};

if (_this isEqualTo []) exitWith {
    {[_x] call FUNC(edenAttributeChanged);} forEach (all3DENEntities select 0);
};

params ["_object", ["_persistent", false], ["_delete", false]];

if !(_persistent) then {
    _persistent = (_object get3DENAttribute QGVAR(persistent))#0;
};

private _id = (_object get3DENAttribute QGVAR(persistenceID))#0;
if (_id isEqualType true) then {
    _id = "";
};

if (_delete) exitWith {
    _object clear3DENAttribute QGVAR(persistenceID);
    private _index = GVAR(edenPersistenceIdHash)#2 find _object;
    if (_index != -1) then {
        [GVAR(edenPersistenceIdHash), GVAR(edenPersistenceIdHash)#1#_index] call CBA_fnc_hashRem;
    };
};

if (_persistent) then {
    if (_id != "") then {
        if ([GVAR(edenPersistenceIdHash), _id] call CBA_fnc_hashHasKey) then {
            if (_object != ([GVAR(edenPersistenceIdHash), _id] call CBA_fnc_hashGet)) then {
                _id = format ["%1_%2", typeOf _object, call CBA_fnc_createUUID];
                _object set3DENAttribute [QGVAR(persistenceID), _id];
                [GVAR(edenPersistenceIdHash), _id, _object] call CBA_fnc_hashSet;
            };
        } else {
            private _index = GVAR(edenPersistenceIdHash)#2 find _object;
            if (_index != -1) then {
                [GVAR(edenPersistenceIdHash), GVAR(edenPersistenceIdHash)#1#_index] call CBA_fnc_hashRem;
                [GVAR(edenPersistenceIdHash), _id, _object] call CBA_fnc_hashSet;
            } else {
                [GVAR(edenPersistenceIdHash), _id, _object] call CBA_fnc_hashSet;
            };
        };
    } else {
        _id = format ["%1_%2", typeOf _object, call CBA_fnc_createUUID];
        _object set3DENAttribute [QGVAR(persistenceID), _id];
        [GVAR(edenPersistenceIdHash), _id, _object] call CBA_fnc_hashSet;
    };
} else {
    _object clear3DENAttribute QGVAR(persistenceID);
    if ([GVAR(edenPersistenceIdHash), _id] call CBA_fnc_hashHasKey) then {
        [GVAR(edenPersistenceIdHash), _id] call CBA_fnc_hashRem;
    };
};

_id
