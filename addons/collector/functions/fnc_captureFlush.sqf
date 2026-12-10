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
if (GVAR(captureRows) isEqualTo []) exitWith {};
private _rows = GVAR(captureRows);
GVAR(captureRows) = [];
private _stamp = GVAR(captureStamp);
for "_offset" from 0 to (count _rows - 1) step 50 do {
    private _chunk = _rows select [_offset, 50];
    isNil {
        toFixed 4;
        "uksf" callExtension ["collect", [_stamp, _chunk]];
        toFixed -1;
    };
};
