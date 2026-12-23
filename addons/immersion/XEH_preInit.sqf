#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

GVAR(shockwaveArray) = [];
GVAR(suppressionArray)    = [];
GVAR(suppression_currentUnit) = objNull;
GVAR(suppression_suppressed) = false;
GVAR(suppression_threshold) = 0;
GVAR(suppression_lastShotAt) = 0;
GVAR(shockwave_lastShakeAt) = -1;
GVAR(suppression_lastImpactAt) = -1;
GVAR(closeMiss_engagementAge) = 0;
GVAR(closeMiss_lastTriggerAt) = -1e9;
GVAR(closeMiss_lastFiredAt) = -1e9;
GVAR(zeusOpen) = false;
#ifdef DEBUG_MODE_FULL
GVAR(closeMiss_debugTraces) = [];
#endif

if (hasInterface) then {
    ["AllVehicles", "Fired", {call FUNC(fired)}] call CBA_fnc_addClassEventHandler;

    ["unit", {
        params ["_newPlayer"];

        GVAR(suppression_currentUnit) = _newPlayer;
        call FUNC(resetSuppressionEffects);

        GVAR(closeMiss_engagementAge) = 0;
        GVAR(closeMiss_lastTriggerAt) = -1e9;
        GVAR(closeMiss_lastFiredAt) = -1e9;
    }] call CBA_fnc_addPlayerEventHandler;

    ["zen_curatorDisplayLoaded", {
        GVAR(zeusOpen) = true;
        call FUNC(resetSuppressionEffects);
    }] call CBA_fnc_addEventHandler;

    ["zen_curatorDisplayUnloaded", {GVAR(zeusOpen) = false;}] call CBA_fnc_addEventHandler;
};

#include "initSettings.inc.sqf"

ADDON = true;
