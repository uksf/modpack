#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Broadcast rating areas debounced for 5 seconds to avoid a lot of updates in a short time

    Parameters:
        0: Broadcast now <BOOLEAN>

    Return value:
        Nothing

    Example:
        [_broadcastNow] call uksf_arearating_fnc_broadcastRatingAreas
*/
params [["_broadcastNow", false]];

if (!isServer) exitWith {};

if (_broadcastNow) exitWith {
    publicVariable QGVAR(ratingAreas);
};

if (GVAR(ratingBroadcastPending)) exitWith {};

GVAR(ratingBroadcastPending) = true;
[{
    GVAR(ratingBroadcastPending) = false;
    publicVariable QGVAR(ratingAreas);
}, [], 5] call CBA_fnc_waitAndExecute;
