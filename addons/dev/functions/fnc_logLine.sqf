#include "..\script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Writes a dev harness log line through the extension and raw diag_log.

    Parameters:
        0: Log line <STRING>

    Return value:
        True if logged, false if no runId is set <BOOL>

    Example:
        ["line"] call uksf_dev_fnc_logLine
*/

params [["_line", "", [""]]];

if (isNil "uksf_dev_runId") exitWith { false };
if (count _line > 4096) then { _line = (_line select [0, 4090]) + "[...]"; };

diag_log text format ["uksf_dev_logLine [%1]: %2", uksf_dev_runId, _line];
("uksf" callExtension ["devRunLog", [uksf_dev_runId, _line]]) select 0;
true
