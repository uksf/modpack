#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Client side of play admission. Until the server admits this
        connection the player waits on the respawn screen and asks the server
        once a second to decide its play. The admission restores the mission
        respawn time, so the player respawns into play.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_lifecycle_fnc_holdPlay
*/

[QGVAR(playAdmit), {
    params [["_owner", clientOwner]];
    if (_owner isNotEqualTo clientOwner) exitWith {};
    GVAR(playAdmitted) = true;
    setPlayerRespawnTime GVAR(respawnNormal);
    INFO_2("play respawn %1 %2",_owner,GVAR(respawnNormal));
}] call CBA_fnc_addEventHandler;

GVAR(playAdmitted) = false;
GVAR(playHeld) = false;
GVAR(respawnNormal) = 1;
[{
    params ["_args", "_idPFH"];
    if (isNull player) exitWith {};
    if (GVAR(playAdmitted)) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
    if (!GVAR(playHeld)) then {
        GVAR(respawnNormal) = playerRespawnTime;
        if (GVAR(respawnNormal) < 1 || {GVAR(respawnNormal) >= 1e5}) then {
            GVAR(respawnNormal) = getMissionConfigValue ["respawnDelay", 1];
        };
        if (GVAR(respawnNormal) >= 1e5) then {
            GVAR(respawnNormal) = 1;
        };
        GVAR(playHeld) = true;
        GVAR(playWaitAt) = 0;
        INFO_1("play hold %1",GVAR(respawnNormal));
    };
    setPlayerRespawnTime 1e6;
    if (getPlayerUID player isEqualTo "") exitWith {};
    if (diag_tickTime >= GVAR(playWaitAt)) then {
        GVAR(playWaitAt) = diag_tickTime + 1;
        [QGVAR(playWait), [getPlayerUID player, clientOwner]] call CBA_fnc_serverEvent;
    };
}, 0, []] call CBA_fnc_addPerFrameHandler;
