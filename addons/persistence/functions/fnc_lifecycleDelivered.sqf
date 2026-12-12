#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Reports the shutdown save outcome. Done only when the extension
        confirmed a matching receipt. The token is the outcome string and
        is not parsed here.

    Parameter(s):
        0: Phase <STRING>
        1: Result, "done" or "failed" <STRING>
        2: Token <STRING>

    Return Value:
        None

    Example:
        ["shutdown", "failed", "unconfirmed"] call uksf_persistence_fnc_lifecycleDelivered
*/
params ["_phase", "_result", ["_token", ""]];

[QEGVAR(lifecycle,report), ["persistence", _phase, _result, _token]] call CBA_fnc_serverEvent;
