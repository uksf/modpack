#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Send this machine's admission hello to the server: the producer id it holds, whether capture is open and whether its token is stored, and its clientOwner.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_clientHello
*/
private _producerId = [0, missionNamespace getVariable [QGVAR(producerId), 0]] select GVAR(captureActive);
[_producerId, GVAR(captureActive), GVAR(tokenStored), clientOwner] remoteExecCall [QFUNC(admitHello), 2];
