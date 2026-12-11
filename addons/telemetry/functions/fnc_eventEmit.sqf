#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Buffer a flat event in the telemetry row format.
    Parameter(s):
        0: Event kind <NUMBER>
        1: Event fields <ARRAY>
        2: UTC event stamp <ARRAY> (Optional)
    Return Value:
        None
    Example:
        [1, [netId player]] call uksf_telemetry_fnc_eventEmit
*/
params ["_kind", "_fields", ["_stamp", []]];
if !(missionNamespace getVariable [QGVAR(captureActive), false]) exitWith {};
if (_stamp isEqualTo []) then {
    private _utc = systemTimeUTC;
    _stamp = [(_utc select 3) * 3600 + (_utc select 4) * 60 + (_utc select 5), _utc select 6];
};
private _row = [_kind];
_row append _fields;
_row resize 15;
for "_index" from (count _fields + 1) to 14 do {_row set [_index, ""]};
private _frames = GVAR(captureFrames);
if (_frames isEqualTo [] || {(_frames select -1 select 0) isNotEqualTo _stamp}) then {
    _frames pushBack [_stamp, [_row]];
} else {
    (_frames select -1 select 1) pushBack _row;
};
GVAR(captureFrames) = _frames;
