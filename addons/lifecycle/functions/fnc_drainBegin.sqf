#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Starts the drain with whether upload is required and the release
        threshold. Waits again on every producer without a departed result,
        so a shutdown drain after a restart drain asks again for upload
        results.

    Parameter(s):
        0: Upload required <BOOL>
        1: Release threshold seconds <NUMBER>

    Return Value:
        None

    Example:
        [true, 30] call uksf_lifecycle_fnc_drainBegin
*/
params ["_upload", "_hold"];

{
    if ((GVAR(results) get _x) isNotEqualTo "departed") then {
        GVAR(results) deleteAt _x;
    };
} forEach keys GVAR(results);
GVAR(waiting) = createHashMap;
{
    if !(_x in GVAR(results)) then {
        (GVAR(waiting) getOrDefaultCall [_y, {[]}, true]) pushBack _x;
    };
} forEach GVAR(producerOwners);
GVAR(drain) = createHashMapFromArray [
    ["upload", _upload],
    ["releaseAt", diag_tickTime + _hold]
];
