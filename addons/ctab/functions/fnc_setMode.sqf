#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Switches the open cTab Android dialog to a mode.
        cTab hides its own pages and raises uksf_ctab_modeChanged, which shows the launcher or an app.
        Does nothing when the Android dialog is not open, or when the dialog that queued the change has closed, so a late call cannot change the mode of a closed or newer dialog.

    Parameter(s):
        0: cTab mode, "UKSF_APPS" for the launcher or "UKSF_APP_<id>" for an app <STRING>
        1: Dialog that requested the change, checked to be still open (optional) <DISPLAY>

    Return Value:
        Nothing

    Example:
        ["UKSF_APP_route", _display] call uksf_ctab_fnc_setMode
*/
params [["_mode", MODE_LAUNCHER, [""]], ["_display", "", ["", displayNull]]];

if (isNil "cTabIfOpen" || {(cTabIfOpen select 1) != ANDROID_DIALOG}) exitWith {};
if (_display isEqualType displayNull && {isNull _display}) exitWith {};

[ANDROID_DIALOG, [["mode", _mode]]] call cTab_fnc_setSettings;
