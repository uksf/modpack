#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Adds persistence actions

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_persistence_fnc_addPersistenceActions
*/

private _fnc_children = {
    private _actions = [];

    private _action = [QGVAR(startShutdown), "Save and Shutdown", "", {}, {MULTIPLAYER_ADMIN_OR_WHITELISTED}, {
        private _actions = [];

        private _action = [QGVAR(startShutdownConfirm), "Confirm", "", {["shutdown"] call EFUNC(lifecycle,request)}, {MULTIPLAYER_ADMIN_OR_WHITELISTED}] call ace_interact_menu_fnc_createAction;
        _actions pushBack [_action, [], _player];

        _actions
    }] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    {
        _x params ["_transition", "_name"];
        _action = [format [QGVAR(saveAnd%1), _transition], _name, "", {}, {MULTIPLAYER_ADMIN_OR_WHITELISTED}, {
            params ["", "", "_transition"];
            private _action = [format [QGVAR(saveAnd%1Confirm), _transition], "Confirm", "", {
                params ["", "", "_transition"];
                [_transition] call EFUNC(lifecycle,request);
            }, {MULTIPLAYER_ADMIN_OR_WHITELISTED}, {}, _transition] call ace_interact_menu_fnc_createAction;
            [[_action, [], _player]]
        }, _transition] call ace_interact_menu_fnc_createAction;
        _actions pushBack [_action, [], _player];
    } forEach [["end", "Save and End Mission"], ["restart", "Save and Restart Mission"]];

    _action = [QGVAR(showPersistentObjects), "Show Persistent Objects", "", {[] call FUNC(showPersistentObjects)}, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(persistentObjectIconsPFHID) == -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(hidePersistentObjects), "Hide Persistent Object Markers", "", {
        [GVAR(persistentObjectIconsPFHID)] call CBA_fnc_removePerFrameHandler;
        GVAR(persistentObjectIconsPFHID) = -1;
    }, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(persistentObjectIconsPFHID) != -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(showAbortedObjects), "Show Aborted Objects", "", {[QGVAR(requestAbortedObjects), [player]] call CBA_fnc_serverEvent}, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {count GVAR(abortedObjectIds) > 0} && {GVAR(abortedObjects) isEqualTo []}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(hideabortedObjects), "Hide Aborted Objects", "", {
        [GVAR(abortedObjectPFHID)] call CBA_fnc_removePerFrameHandler;
        GVAR(abortedObjectPFHID) = -1;
        {deleteVehicle (_x#1)} forEach GVAR(abortedObjectInteractionObjects);
        GVAR(abortedObjectInteractionObjects) = [];
        GVAR(abortedObjects) = [];
    }, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(abortedObjects) isNotEqualTo []}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(showPersistenceMarkers), "Show Persistence Markers", "", {[] call FUNC(showPersistenceMarkers)}, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(persistenceMarkersPFHID) == -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(hidePersistenceMarkers), "Hide Persistence Markers", "", {
        [GVAR(persistenceMarkersPFHID)] call CBA_fnc_removePerFrameHandler;
        GVAR(persistenceMarkersPFHID) = -1;
    }, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(persistenceMarkersPFHID) != -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(showDisconnectedPositions), "Show Disconnected Positions", "", {[] call FUNC(showDisconnectedPositions)}, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(disconnectedPositionsPFHID) == -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(hideDisconnectedPositions), "Hide Disconnected Positions", "", {
        [GVAR(disconnectedPositionsPFHID)] call CBA_fnc_removePerFrameHandler;
        GVAR(disconnectedPositionsPFHID) = -1;
    }, {MULTIPLAYER_ADMIN_OR_WHITELISTED && {GVAR(disconnectedPositionsPFHID) != -1}}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _action = [QGVAR(inspectSavedData), "Inspect Saved Data", "", {[] call FUNC(inspectSavedData)}, {MULTIPLAYER_ADMIN_OR_WHITELISTED}] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _player];

    _actions
};

private _action = [QGVAR(actions), "Persistence", "", {}, {true}, _fnc_children] call ace_interact_menu_fnc_createAction;
["CAManBase", 1, ["ACE_SelfActions"], _action, true] call ace_interact_menu_fnc_addActionToClass;
