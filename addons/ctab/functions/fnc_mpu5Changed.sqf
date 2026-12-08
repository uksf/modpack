#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Checks whether the radios that the player carries changed since the MPU-5 app was built.
        When they changed, it rebuilds the app, so no control writes to a radio that the player no longer carries.

    Parameter(s):
        None

    Return Value:
        Radios changed <BOOL>

    Example:
        if (call uksf_ctab_fnc_mpu5Changed) exitWith {}
*/

if (([] call acre_api_fnc_getCurrentRadioList) isEqualTo GVAR(mpu5Inventory)) exitWith {false};
call FUNC(mpu5Reopen);
true
