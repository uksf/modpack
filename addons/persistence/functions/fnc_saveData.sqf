#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Saves data to namespace

    Parameter(s):
        None

    Return Value:
        Delivery sequence number of the API save, 0 when nothing was sent <NUMBER>

    Example:
        call uksf_persistence_fnc_saveData
*/

if (!GVAR(dataSaved)) exitWith {0};

private _startedAt = diag_tickTime;
private _profile = if (missionNamespace getVariable [QGVAR(terminalSubmit), false] && {!isNil QGVAR(stagedProfile)}) then {
    GVAR(stagedProfile)
} else {
    [GVAR(dataNamespace)] call CBA_fnc_serializeNamespace
};
profileNamespace setVariable [GVAR(key), _profile];
private _serialisedAt = diag_tickTime;
saveProfileNamespace;
INFO_2("Profile save: serialise %1 ms, write %2 ms",round ((_serialisedAt - _startedAt) * 1000),round ((diag_tickTime - _serialisedAt) * 1000));
call FUNC(saveDataApi)
