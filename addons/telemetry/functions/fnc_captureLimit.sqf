#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write one RPT warning for each producer that has exhausted its segment limit. A warning already read from status is logged without a second read.
    Parameter(s):
        0: Warning field already read from status, empty to read it <STRING>
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureLimit
*/
params [["_warning", "", [""]]];
if (_warning isEqualTo "") then {
    if (diag_tickTime >= GVAR(limitCheckAt)) then {
        GVAR(limitCheckAt) = diag_tickTime + 5;
        private _status = ("uksf" callExtension ["telemetryStatus", []])#0;
        if ((_status select [0, 1]) == "[") then {
            _warning = (parseSimpleArray _status) param [11, ""];
        };
    };
};
if (_warning isEqualTo "") exitWith {};
{
    private _line = _x;
    while {_line select [0, 1] == " "} do {_line = _line select [1]};
    if (_line isEqualTo "" || {_line in GVAR(limitWarned)}) then { continue };
    GVAR(limitWarned) pushBack _line;
    diag_log text format ["[UKSF telemetry] %1", _line];
} forEach (_warning splitString "|");
