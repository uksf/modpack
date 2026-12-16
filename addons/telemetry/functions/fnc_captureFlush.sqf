#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Hand buffered telemetry chunks to the extension, one call per chunk. Each chunk already carries a "#" stamp row. A rise in the extension's cumulative dropped count triggers the segment-limit check.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureFlush
*/
private _chunks = GVAR(captureChunks);
private _current = GVAR(captureChunk);
if (_current isNotEqualTo []) then {_chunks pushBack _current};
GVAR(captureChunks) = [];
GVAR(captureChunk) = [];
GVAR(captureChunkRows) = 0;
GVAR(captureChunkStamp) = [];
GVAR(captureChunkBytes) = 0;
if (_chunks isEqualTo []) exitWith {};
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
