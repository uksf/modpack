#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Send this machine's admission hello to the server: the producer id it holds once its capture has opened, 0 before that, whether capture is open, whether its token is stored, and its clientOwner. The producer id is still sent after seal, so a sealed spool can receive its upload token.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_telemetry_fnc_clientHello
*/
[missionNamespace getVariable [QGVAR(producerId), 0], GVAR(captureActive), GVAR(tokenStored), clientOwner] remoteExecCall [QFUNC(admitHello), 2];
