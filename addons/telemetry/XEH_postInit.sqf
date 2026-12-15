#include "script_component.hpp"

if (isServer) then {
    addMissionEventHandler ["PlayerDisconnected", {_this call FUNC(admitLeave)}];
    call FUNC(admitBegin);
} else {
    [{
        params ["", "_idPFH"];
        if (GVAR(admitDone) || {GVAR(sealStarted) && {(missionNamespace getVariable [QGVAR(producerId), 0]) isEqualTo 0}}) exitWith {
            [_idPFH] call CBA_fnc_removePerFrameHandler;
        };
        call FUNC(clientHello);
    }, 2, []] call CBA_fnc_addPerFrameHandler;
};

#include "postInit_lifecycle.inc.sqf"
