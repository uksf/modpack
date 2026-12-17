#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Sample one entry through captureEntry while a cost sample runs, and charge the time of crate and object entries to the objects area.
    Parameter(s):
        0: Sampler entry <ARRAY>
        1: Time <NUMBER>
        2: Ring interval <NUMBER>
    Return Value:
        Next ring index, -1 when the entry leaves the sampler <NUMBER>
    Example:
        [_entry, diag_tickTime, 0.2] call uksf_telemetry_fnc_captureEntryCosted
*/
if !((_this select 0) param [14, false]) exitWith {_this call FUNC(captureEntry)};
COST_START
private _next = _this call FUNC(captureEntry);
COST_END("objects")
_next
