#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Creates icons on persistent objects with type names and colour coding

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_persistence_fnc_showPersistentObjects
*/
#define INTERVAL 10

[QGVAR(requestPersistentObjectsHash), [player]] call CBA_fnc_serverEvent;

GVAR(persistentObjectIconsPFHID) = [{
    params ["_args", "_idPFH"];

    if (EGVAR(zeus,debugKill)) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
        GVAR(persistentObjectIconsPFHID) = -1;
    };

    _args params ["_time"];

    if (CBA_missionTime > (_time + INTERVAL)) then {
        [QGVAR(requestPersistentObjectsHash), [player]] call CBA_fnc_serverEvent;
        _args set [0, CBA_missionTime];
    };

    private _iconSpacing = 0.0125;
    {
        _x params ["_id", "_object"];

        if (isNull _object) then {continue};

        private _pos = _object modelToWorld [0,0,0];

        private _type = typeOf _object;
        private _colour = [1,1,1,1];
        if (_object isKindOf "AllVehicles") then {
            _colour = [0.3,0.5,1,1];
        } else {
            if (_object isKindOf "Building") then {
                _colour = [1,0.9,0.2,1];
            } else {
                if (_object isKindOf "Thing") then {
                    _colour = [0.2,1,0.2,1];
                };
            };
        };

        drawIcon3D ["", _colour, _pos, 0, 0, 0, _type, 1, 0.025, "TahomaB", "center"];
        drawIcon3D ["", _colour, _pos, 0, 0, 0, _id, 1, 0.025, "TahomaB", "center", false, 0, _iconSpacing];
    } forEach GVAR(persistentObjects);
}, 0, [0]] call CBA_fnc_addPerFrameHandler;
