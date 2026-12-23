#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Buffer a telemetry row into the current chunk. A marker opens the chunk when the stamp changes, and a new chunk starts at 50 rows or an estimated 32 KB. The estimate counts 160 bytes per row and the string length of a marker row, so it is not the serialised byte count, and one large row can exceed it. Fields are stored as given, including nested arrays.
        While capture is paused only the recording rows are buffered: kind 18 mission header, kind 20 mission end, kind 26 producer admission and kind 42 area switch.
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
if !(GVAR(captureActive)) exitWith {};
if (GVAR(capturePaused) && {!(_kind in [18, 20, 26, 42])}) exitWith {};
if (_stamp isEqualTo []) then {_stamp = call FUNC(captureStamp)};
private _row = [_kind];
_row append _fields;
private _added = 160;
if (_kind in [21, 22]) then {_added = count str _row};
private _chunk = GVAR(captureChunk);
private _rows = GVAR(captureChunkRows);
private _bytes = GVAR(captureChunkBytes);
if ((_rows >= 50 || {_bytes + _added > 32768}) && {_chunk isNotEqualTo []}) then {
    GVAR(captureChunks) pushBack _chunk;
    _chunk = [];
    _rows = 0;
    _bytes = 0;
    GVAR(captureChunkStamp) = [];
};
if (GVAR(captureChunkStamp) isNotEqualTo _stamp) then {
    _chunk pushBack (["#"] + _stamp);
    GVAR(captureChunkStamp) = _stamp;
    _bytes = _bytes + 40;
};
_chunk pushBack _row;
GVAR(captureChunk) = _chunk;
GVAR(captureChunkRows) = _rows + 1;
GVAR(captureChunkBytes) = _bytes + _added;
