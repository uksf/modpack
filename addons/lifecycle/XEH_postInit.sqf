#include "script_component.hpp"

if (!isServer) exitWith {};

private _openAt = diag_tickTime + 120;
[{
    params ["_args", "_idPFH"];
    if (GVAR(admitting) || {GVAR(phase) isNotEqualTo ""}) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if (diag_tickTime < (_args select 0)) exitWith {};
    [_idPFH] call CBA_fnc_removePerFrameHandler;
    GVAR(admitting) = true;
    diag_log text "[LC] admit fallback";
}, 1, [_openAt]] call CBA_fnc_addPerFrameHandler;
