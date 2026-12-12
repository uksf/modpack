#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Admit connected machines after the server producer open returned ok.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_admitConnected
*/
if (!isServer) exitWith {};
if (missionNamespace getVariable [QGVAR(admitConnected), false]) exitWith {};
GVAR(admitConnected) = true;

addMissionEventHandler ["PlayerConnected", {call FUNC(admitJoin)}];
addMissionEventHandler ["PlayerDisconnected", {_this call FUNC(admitLeave)}];

if (GVAR(admitWatchId) < 0) then {
    GVAR(admitWatchId) = [FUNC(admitWatch), 0.5, []] call CBA_fnc_addPerFrameHandler;
};

{
    private _owner = owner _x;
    [_owner, getPlayerUID _x, name _x] call FUNC(admitOwner);
} forEach (allPlayers + (entities "HeadlessClient_F" - allPlayers));
