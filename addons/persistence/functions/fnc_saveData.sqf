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

private _eventData = if (missionNamespace getVariable [QGVAR(terminalSubmit), false] && {!isNil QGVAR(stagedPayload)}) then {
    GVAR(stagedPayload)
} else {
    call FUNC(sessionPayload)
};
private _data = _eventData getOrDefault ["data", createHashMap];
private _objectCount = count (_data getOrDefault ["objects", []]);
private _playerCount = count (_data getOrDefault ["players", createHashMap]);
INFO_2("API persistence save: %1 objects, %2 players",_objectCount,_playerCount);
private _sendStart = diag_tickTime;
private _seq = ["persistence_save", _eventData, 6] call EFUNC(api,sendEvent);
INFO_1("API persistence save sent in %1 ms",round ((diag_tickTime - _sendStart) * 1000));
_seq
