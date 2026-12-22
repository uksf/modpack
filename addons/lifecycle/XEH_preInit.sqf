#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

if (isServer) then {
    GVAR(participants) = [];
    GVAR(runId) = call CBA_fnc_createUUID;
    GVAR(generation) = 0;
    GVAR(reportSequence) = 0;
    GVAR(locked) = false;
    GVAR(goal) = "";
    GVAR(phase) = "";
    GVAR(phaseToken) = 0;
    GVAR(phaseDeadlineAt) = 0;
    GVAR(reports) = createHashMap;
    GVAR(members) = [];
    GVAR(producers) = [];
    GVAR(producerOwners) = createHashMap;
    GVAR(announced) = createHashMap;
    GVAR(waiting) = createHashMap;
    GVAR(results) = createHashMap;
    GVAR(present) = createHashMap;
    GVAR(unreleased) = createHashMap;
    GVAR(captureClosed) = false;
    GVAR(commandStarted) = false;
    GVAR(ended) = false;
    GVAR(admissions) = createHashMap;
    GVAR(connections) = createHashMap;
    {
        private _info = getUserInfo _x;
        private _owner = _info param [1, -1];
        if (_owner >= 0) then {GVAR(connections) set [_owner, [_x, _info]]};
    } forEach allUsers;
    addMissionEventHandler ["PlayerConnected", {
        params ["", "", "", "", "_owner", "_join"];
        GVAR(connections) set [_owner, [_join, getUserInfo _join]];
    }];
    [QGVAR(playWait), {_this call FUNC(decide)}] call CBA_fnc_addEventHandler;
    addMissionEventHandler ["EntityRespawned", {
        params ["_entity"];
        if (isPlayer _entity) then {
            _entity setVariable [QGVAR(inPlay), true];
        };
    }];
    [QGVAR(report), {_this call FUNC(participantReport)}] call CBA_fnc_addEventHandler;
    [QGVAR(sealed), {_this call FUNC(producerResult)}] call CBA_fnc_addEventHandler;
    addMissionEventHandler ["PlayerDisconnected", {
        params ["", "", "", "", "_owner", "_join"];
        _this call FUNC(leave);
        private _connection = GVAR(connections) getOrDefault [_owner, []];
        if (_connection isNotEqualTo [] && {(_connection select 0) isEqualTo _join}) then {
            GVAR(connections) deleteAt _owner;
        };
        [[_owner, _join]] call FUNC(connectionGone);
    }];

    addMissionEventHandler ["MPEnded", {
        GVAR(ended) = true;
        INFO("MPEnded");
    }];
};

if (isMultiplayer && {hasInterface}) then {
    call FUNC(holdPlay);
};

[QGVAR(shutdownStarted), {
    if (!hasInterface) exitWith {};
    INFO("shutdown notice shown");
    [QEGVAR(common,textTiles), [parseText format ["<t align = 'center' size = '1.6' color = '#00FF00'>Server Shutdown Started</t>"], [0.25, 0.5, 0.5, 0.07], [1, 1], 5]] call CBA_fnc_localEvent;
}] call CBA_fnc_addEventHandler;

ADDON = true;
