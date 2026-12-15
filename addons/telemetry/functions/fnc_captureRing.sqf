#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Visit the share of one ring that is due this frame. A cursor walks the ring and each frame adds count * frame time / interval visits of credit, so every entry is visited once per interval without deadlines, scans or shifts.
        A frame visits each entry at most once, and an entry already sampled at this time is passed over. Whole credit a frame cannot spend is dropped, so a long frame does not cause a burst of catch-up samples.
        An entry that leaves the ring is replaced by the ring's last entry and goes to the end of the ring the sample chose.
        Ring: entries, interval, cursor, credit. Entry index 2 holds the previous sample time.
    Parameter(s):
        0: Rings <ARRAY>
        1: Ring index <NUMBER>
        2: Time <NUMBER>
        3: Frame time <NUMBER>
        4: Sample code, given [entry, time, interval], returning the next ring index or -1 to drop the entry <CODE>
    Return Value:
        None
    Example:
        [GVAR(captureRings), 0, diag_tickTime, diag_deltaTime, uksf_telemetry_fnc_captureEntry] call uksf_telemetry_fnc_captureRing
*/
params ["_rings", "_ringIndex", "_now", "_deltaTime", "_sample"];
private _ring = _rings select _ringIndex;
_ring params ["_entries", "_interval", ["_cursor", 0], ["_credit", 0]];
private _count = count _entries;
_credit = _credit + _count * _deltaTime / _interval;
private _visits = (floor _credit) min _count;
_credit = _credit - floor _credit;
while {_visits > 0 && {_entries isNotEqualTo []}} do {
    _visits = _visits - 1;
    if (_cursor >= count _entries) then {_cursor = 0};
    private _entry = _entries select _cursor;
    private _next = _ringIndex;
    if ((_entry select 2) < _now) then {
        PROFILE_START(entry)
        _next = [_entry, _now, _interval] call _sample;
        PROFILE_STOP(entry)
        _entry set [2, _now];
    };
    if (_next isEqualTo _ringIndex) then {
        _cursor = _cursor + 1;
    } else {
        private _last = _entries deleteAt ((count _entries) - 1);
        if (_cursor < count _entries) then {_entries set [_cursor, _last]};
        if (_next >= 0) then {((_rings select _next) select 0) pushBack _entry};
    };
};
_ring set [2, _cursor];
_ring set [3, _credit];
