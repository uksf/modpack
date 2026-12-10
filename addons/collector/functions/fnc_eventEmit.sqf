#include "\u\uksf\addons\collector\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Buffer a flat event in the collector row format.
    Parameter(s):
        0: Event kind <NUMBER>
        1: Event fields <ARRAY>
    Return Value:
        None
    Example:
        [1, [netId player]] call uksf_collector_fnc_eventEmit
*/
params ["_kind", "_fields"];
if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
if (GVAR(captureRows) isEqualTo []) then {
    private _utc = systemTimeUTC;
    GVAR(captureStamp) = (_utc select 3) * 3600000 + (_utc select 4) * 60000 + (_utc select 5) * 1000 + (_utc select 6);
};
private _row = [_kind];
_row append _fields;
_row resize 15;
for "_index" from (count _fields + 1) to 14 do {_row set [_index, ""]};
GVAR(captureRows) pushBack _row;
