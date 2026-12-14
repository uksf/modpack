#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Hand buffered telemetry rows to the extension, one call per 50 rows. Each chunk carries a "#" stamp row before the rows of each stamp. A rise in the extension's cumulative dropped count triggers the segment-limit check.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFlush
*/
private _frames = GVAR(captureFrames);
if (_frames isEqualTo []) exitWith {};
GVAR(captureFrames) = [];
private _chunks = [];
private _chunk = [];
private _rows = 0;
{
    _x params ["_stamp", "_frameRows"];
    private _marker = ["#"] + _stamp;
    if (_rows >= 50) then {
        _chunks pushBack _chunk;
        _chunk = [];
        _rows = 0;
    };
    _chunk pushBack _marker;
    {
        if (_rows >= 50) then {
            _chunks pushBack _chunk;
            _chunk = [_marker];
            _rows = 0;
        };
        _chunk pushBack _x;
        _rows = _rows + 1;
    } forEach _frameRows;
} forEach _frames;
_chunks pushBack _chunk;
isNil {
    toFixed 4;
    {
        private _reply = "uksf" callExtension ["telemetry", [(_x select 0) select [1, 5], _x]];
        if (_reply isEqualType []) then {_reply = _reply select 0};
        if (_reply isNotEqualTo GVAR(droppedSeen)) then {
            GVAR(droppedSeen) = _reply;
            call FUNC(captureLimit);
        };
    } forEach _chunks;
    toFixed -1;
};
