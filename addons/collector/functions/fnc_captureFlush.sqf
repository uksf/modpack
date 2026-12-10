#include "\u\uksf\addons\collector\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Hand buffered collector rows to the extension in bounded chunks.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_collector_fnc_captureFlush
*/
private _frames = GVAR(captureFrames);
if (_frames isEqualTo []) exitWith {};
GVAR(captureFrames) = [];
{
    _x params ["_stamp", "_frameRows"];
    for "_offset" from 0 to (count _frameRows - 1) step 50 do {
        private _chunk = [_stamp];
        _chunk append (_frameRows select [_offset, 50]);
        isNil {
            toFixed 4;
            "uksf" callExtension ["collect", [_stamp, _chunk]];
            toFixed -1;
        };
    };
} forEach _frames;
