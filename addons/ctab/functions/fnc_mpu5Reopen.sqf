#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Rebuilds the open MPU-5 app on the next frame, so its page and radio lists match the radios that the player carries now.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_mpu5Reopen
*/

if (GVAR(currentApp) != "mpu5" || {GVAR(content) isEqualTo []}) exitWith {};

[{
    params ["_display"];
    if (isNull _display || {GVAR(currentApp) != "mpu5"}) exitWith {};
    [_display] call FUNC(closeContent);
    [_display, "mpu5"] call FUNC(openApp);
}, [ctrlParent (GVAR(content) select 0)]] call CBA_fnc_execNextFrame;
