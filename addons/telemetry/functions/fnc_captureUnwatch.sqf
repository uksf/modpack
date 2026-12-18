#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Remove an entity's capture handlers and take it out of the sampler. Its identity, seat, status and loadout baselines are cleared, so a later claim writes them again.
    Parameter(s):
        0: Entity <OBJECT>
    Return Value:
        None
    Example:
        [player] call uksf_telemetry_fnc_captureUnwatch
*/
params ["_unit"];
private _watchKey = _unit getVariable [QGVAR(captureWatchKey), -1];
if ((GVAR(captureWatched) getOrDefault [_watchKey, objNull]) isEqualTo _unit) then {
    GVAR(captureWatched) deleteAt _watchKey;
    GVAR(capturePending) deleteAt _watchKey;
};
{
    _x params ["_event", "_handler"];
    _unit removeEventHandler [_event, _handler];
} forEach (_unit getVariable [QGVAR(captureWatchHandlers), []]);
_unit setVariable [QGVAR(captureWatchHandlers), []];
_unit setVariable [QGVAR(captureWatched), false];
_unit setVariable [QGVAR(capturePendingQueued), false];
_unit setVariable [QGVAR(captureSerial), -1];
_unit setVariable [QGVAR(identityRaw), []];
_unit setVariable [QGVAR(seat), []];
_unit setVariable [QGVAR(status), []];
_unit setVariable [QGVAR(statusChecked), nil];
_unit setVariable [QGVAR(loadout), nil];
_unit setVariable [QGVAR(loadoutSnapshotTime), nil];
