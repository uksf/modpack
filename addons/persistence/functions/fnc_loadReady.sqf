#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Marks the mission loaded only after object load and nested cargo
        writes have finished, then tells lifecycle admission may open.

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
[] call EFUNC(lifecycle,loaded);
