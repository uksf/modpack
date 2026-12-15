#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Marks the mission loaded only after object load and nested cargo
        writes have finished. A shutdown save replaces the stored save only
        once the mission is loaded.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_persistence_fnc_loadReady
*/

if (missionNamespace getVariable [QGVAR(loaded), false]) exitWith {};
if !(missionNamespace getVariable [QGVAR(objectLoadDone), false]) exitWith {};
if (GVAR(cargoPending) > 0) exitWith {};
GVAR(loaded) = true;
