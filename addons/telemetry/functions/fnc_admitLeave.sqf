#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Drop a disconnected machine and write kind 27 for its producer, so the next connection gets a new producer id. A departure of a connection other than the one that holds the owner's producer is ignored, so a late departure never removes a replacement's producer.
        Its departed result [producer, "departed", last seal] goes to the lifecycle drain. The last seal is empty: a producer that leaves has sent no seal to the server, and its leftover spool is copied after exit. The departure is reported to lifecycle, apart from the producer's seal state.

    Parameter(s):
        0: Direct play id <NUMBER>
        1: Player uid <STRING>
        2: Player name <STRING>
        3: Join in progress <BOOL>
        4: Machine owner <NUMBER>
        5: Join id of the departing connection <STRING>

    Return Value:
        None

    Example:
        addMissionEventHandler ["PlayerDisconnected", {_this call uksf_telemetry_fnc_admitLeave}]
*/
params ["", "", "", "", "_owner", "_join"];

private _state = GVAR(admitted) getOrDefault [_owner, []];
if (_state isEqualTo [] || {(_state select 4) isNotEqualTo _join}) exitWith {};
GVAR(admitted) deleteAt _owner;
_state params ["_producerId"];
[27, [_producerId]] call FUNC(eventEmit);
[QEGVAR(lifecycle,sealed), [_producerId, "departed", []]] call CBA_fnc_localEvent;
["producer", [["id", _producerId], ["departed", true]]] call EFUNC(lifecycle,report);
