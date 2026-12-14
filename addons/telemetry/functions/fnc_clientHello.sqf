#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Send this machine's admission hello to the server: its identity, the producer id it holds, whether capture is open and whether its token is stored.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_clientHello
*/
private _producerId = [0, missionNamespace getVariable [QGVAR(producerId), 0]] select GVAR(captureActive);
[getPlayerUID player, profileName, ["hc", "client"] select hasInterface, _producerId, GVAR(captureActive), GVAR(tokenStored)] remoteExecCall [QFUNC(admitHello), 2];
