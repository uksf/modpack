#include "script_component.hpp"
/*
    Author:
        Tim Beswick, Bridgford

    Description:
        Gets unload and optional review actions for a resupply container

    Parameter(s):
        0: Resupply container <OBJECT>
        1: Class entries [[class, name, description], ...] <ARRAY>
        2: Unload search radius <SCALAR>
        3: Review action title <STRING> (Optional)
        4: Review structured text header <STRING> (Optional)
        5: Review display height <SCALAR> (Optional)

    Return Value:
        Array of actions <ARRAY>

    Example:
        [_target, uksf_resupply_golfClasses, 10, "Review Golf Boxes", "Available Golf Crates:", 18] call uksf_resupply_fnc_getContainerActions
*/
params ["_target", "_classes", "_unloadRadius", ["_reviewTitle", ""], ["_reviewHeader", ""], ["_reviewHeight", 15]];

private _actions = [];

if (_reviewTitle isNotEqualTo "") then {
    private _action = [QGVAR(reviewTypes), _reviewTitle, "", {
        params ["", "", "_actionParams"];
        _actionParams params ["_classes", "_reviewHeader", "_reviewHeight"];

        private _descriptions = _classes apply {[_x#1, _x#2] joinString " - "};
        private _text = format ["<t color='#fec400'>%1</t><t><br/><br/>%2</t>", _reviewHeader, _descriptions joinString "<br/>"];
        private _structuredText = composeText [lineBreak, parseText _text];
        [_structuredText, 2 + (0.5 * count _descriptions), ACE_player, _reviewHeight] call ace_common_fnc_displayTextStructured;
    }, {true}, {}, [_classes, _reviewHeader, _reviewHeight]] call ace_interact_menu_fnc_createAction;
    _actions pushBack [_action, [], _target];
};

{
    _x params ["_class", "_name"];

    private _action = [format [QUOTE(GVAR(create)_%1), _name], _name, "", {
        params ["_container", "_player", "_actionParams"];
        _actionParams params ["_class", "_name", "_unloadRadius"];

        [2, [_container, _class, _name, _player, _unloadRadius], {
            params ["_args"];
            _args params ["_container", "_class", "", "_player", "_unloadRadius"];

            private _position = [_container, _class, _player, _unloadRadius, true] call ace_common_fnc_findUnloadPosition;
            if (_position isNotEqualTo []) then {
                createVehicle [_class, _position, [], 0, "CAN_COLLIDE"];
            } else {
                createVehicle [_class, _player, [], 0, "NONE"];
            };
        }, {
            params ["_args"];
            _args params ["", "", "_name"];

            hint format ["Failed to unload %1", _name];
        }, format ["Unloading %1 from container", _name]] call ace_common_fnc_progressBar;
    }, {true}, {}, [_class, _name, _unloadRadius]] call ace_interact_menu_fnc_createAction;

    _actions pushBack [_action, [], _target];
} forEach _classes;

_actions
