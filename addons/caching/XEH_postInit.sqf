#include "script_component.hpp"
#define SERVER_DELAY 3
#define CLIENT_DELAY 1

call FUNC(registerDebugProvider);

if (!GVAR(enabled)) exitWith {
    INFO("Caching is disabled.");
};

INFO("Caching is enabled.");

if (isServer) then {
    [{
        private _groups = allGroups select {!(_x getVariable [QGVAR(excluded), false])};
        private _count = count _groups;
        if (_count == 0) exitWith {};
        private _perFrame = ceil (_count / (diag_fpsMin * SERVER_DELAY));
        [{
            params ["_args", "_idPFH"];
            _args params ["_groups", "_count", "_perFrame", "_index"];

            if (_index >= _count) exitWith {
                [_idPFH] call CBA_fnc_removePerFrameHandler;
            };

            [_groups select [_index, _perFrame]] call FUNC(checkGroupsServer);

            _args set [3, _index + _perFrame];
        }, 0, [_groups, _count, _perFrame, 0]] call cba_fnc_addPerFrameHandler;
    }, SERVER_DELAY, []] call cba_fnc_addPerFrameHandler;
};

if (hasInterface) then {
    [{
        private _groups = allGroups select {!(_x getVariable [QGVAR(excluded), false])};
        private _count = count _groups;
        if (_count == 0) exitWith {};
        private _perFrame = ceil (_count / diag_fpsMin);
        [{
            params ["_args", "_idPFH"];
            _args params ["_groups", "_count", "_perFrame", "_index"];

            if (_index >= _count) exitWith {
                [_idPFH] call CBA_fnc_removePerFrameHandler;
            };

            [_groups select [_index, _perFrame]] call FUNC(checkGroupsClient);

            _args set [3, _index + _perFrame];
        }, 0, [_groups, _count, _perFrame, 0]] call cba_fnc_addPerFrameHandler;
    }, CLIENT_DELAY, []] call cba_fnc_addPerFrameHandler;
};


