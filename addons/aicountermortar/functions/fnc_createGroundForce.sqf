#include "script_component.hpp"
/*
    Author:
        Bridg

    Description:
        Creates ground hunter force type

    Parameters:
        0: Spawn position <ARRAY>
        1: Target position <ARRAY>

    Return value:
        Nothing

    Example:
        [_spawnPosition, _targetPosition] call uksf_aicountermortar_fnc_createGroundForce
*/
params ["_spawnPosition", "_targetPosition"];

[_spawnPosition, east, GVAR(unitPool), GVAR(groundVehiclePool), {-1}, {
    params ["_targetPosition", "_group", "_vehicle"];

    _vehicle setUnloadInCombat [true, true];
    [_group, _targetPosition] call FUNC(assignWaypoints);

    private _index = _vehicle addMPEventHandler ["MPHit", {
        params ["_vehicle"];

        if (!isServer) exitWith {};

        private _index = _vehicle getVariable [QGVAR(hitEHID), -1];
        if (_index >= 0) then {
            _vehicle removeMPEventHandler ["MPHit", _index];
        };

        [{GVAR(counterInProgress) = false}, [], 900] call CBA_fnc_waitAndExecute;
    }];

    _vehicle setVariable [QGVAR(hitEHID), _index, true];
}, [_targetPosition]] call EFUNC(common,spawnGroupVehicle);
