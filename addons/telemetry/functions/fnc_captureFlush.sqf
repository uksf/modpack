#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Hand buffered telemetry rows to the extension in bounded chunks.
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
{
    _x params ["_stamp", "_frameRows"];
    for "_offset" from 0 to (count _frameRows - 1) step 50 do {
        private _chunk = [["#", _stamp select 0, _stamp select 1, _stamp select 2, _stamp select 3, _stamp select 4]];
        _chunk append (_frameRows select [_offset, 50]);
        isNil {
            toFixed 4;
            private _reply = "uksf" callExtension ["telemetry", [_stamp, _chunk]];
            toFixed -1;
            if (_reply isEqualType []) then {_reply = _reply select 0};
            if (_reply isNotEqualTo "0") then {call FUNC(captureLimit)};
        };
    };
} forEach _frames;
