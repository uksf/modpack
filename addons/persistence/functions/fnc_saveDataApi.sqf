#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Saves persistence data to the API via the unified SQF event wire.
        Builds a hashmap-based session and ships it as the `data` payload of a
        persistence_save event — extension forwards the SQF bytes verbatim, API
        parses with SqfNotationParser and converts to DomainPersistenceSession.

        Bypasses CBA_fnc_encodeJSON entirely on the large session payload — at
        ~500 objects + 40 players, encodeJSON took ~43s; this path takes ~20ms.

    Parameter(s):
        0: Partial save <BOOL> (default: false)

    Return Value:
        Delivery sequence number <NUMBER>

    Example:
        [false] call uksf_persistence_fnc_saveDataApi
*/
params [["_partial", false, [false]]];

if (!GVAR(dataSaved)) exitWith {0};

private _eventData = if (missionNamespace getVariable [QGVAR(terminalSubmit), false] && {!isNil QGVAR(stagedPayload)}) then {
    GVAR(stagedPayload)
} else {
    [_partial] call FUNC(sessionPayload)
};
GVAR(submittedPayload) = _eventData;
GVAR(publishCount) = (missionNamespace getVariable [QGVAR(publishCount), 0]) + 1;
private _data = _eventData getOrDefault ["data", createHashMap];
private _objectCount = count (_data getOrDefault ["objects", []]);
private _playerCount = count (_data getOrDefault ["players", createHashMap]);
INFO_2("API persistence save: %1 objects, %2 players",_objectCount,_playerCount);
private _sendStart = diag_tickTime;
private _seq = ["persistence_save", _eventData, 6] call EFUNC(api,sendEvent);
INFO_1("API persistence save sent in %1 ms",round ((diag_tickTime - _sendStart) * 1000));
_seq
