#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Enables or disables client conspicuity player event handlers and periodic check

    Parameters:
        0: Enabled <BOOL>

    Return value:
        None

    Example:
        [true] call uksf_mission_fnc_setConspicuityEnabled
*/
params ["_enabled"];

if (!hasInterface) exitWith {};

if (GVAR(conspicuityLoadoutEHID) >= 0) then {
    ["loadout", GVAR(conspicuityLoadoutEHID)] call CBA_fnc_removePlayerEventHandler;
    GVAR(conspicuityLoadoutEHID) = -1;
};
if (GVAR(conspicuityWeaponEHID) >= 0) then {
    ["weapon", GVAR(conspicuityWeaponEHID)] call CBA_fnc_removePlayerEventHandler;
    GVAR(conspicuityWeaponEHID) = -1;
};
if (GVAR(conspicuityVehicleEHID) >= 0) then {
    ["vehicle", GVAR(conspicuityVehicleEHID)] call CBA_fnc_removePlayerEventHandler;
    GVAR(conspicuityVehicleEHID) = -1;
};
if (GVAR(conspicuityPFHID) >= 0) then {
    [GVAR(conspicuityPFHID)] call CBA_fnc_removePerFrameHandler;
    GVAR(conspicuityPFHID) = -1;
};

if (_enabled) then {
    GVAR(conspicuityLoadoutEHID) = ["loadout", {[_this#0] call FUNC(conspicuity)}, true] call CBA_fnc_addPlayerEventHandler;
    GVAR(conspicuityWeaponEHID) = ["weapon", {call FUNC(conspicuity)}, true] call CBA_fnc_addPlayerEventHandler;
    GVAR(conspicuityVehicleEHID) = ["vehicle", {[_this#0] call FUNC(conspicuity)}, true] call CBA_fnc_addPlayerEventHandler;
    GVAR(conspicuityPFHID) = [{
        [player] call FUNC(conspicuity);
    }, 30] call CBA_fnc_addPerFrameHandler;
};
