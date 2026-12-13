#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Builds one session payload from the namespace. Capture stores the
        result and terminal submission publishes that value, not a later rebuild.

    Parameter(s):
        0: Partial save <BOOL> (default: false)
        1: Frozen members. Omitted means every stored player. An explicit empty array stays empty <ARRAY>

    Return Value:
        persistence_save event data <HASHMAP>

    Example:
        [false, _members] call uksf_persistence_fnc_sessionPayload
*/
params [["_partial", false, [false]]];

private _explicitMembers = count _this > 1;
private _members = _this param [1, []];
private _uids = GVAR(playerUids);
if (_explicitMembers) then {
    _uids = _members select {_x#2 isEqualTo "player"} apply {_x#0};
};

private _fnc_copy = {
    params ["_value"];
    if (_value isEqualType []) exitWith { +_value };
    _value
};

private _objects = GVAR(dataNamespace) getVariable [QGVAR(objects), []];
private _objectHashmaps = _objects apply {
    private _object = _x;
    private _aceFortify = _object param [IDX_OBJ_ACEFORTIFY, []];
    if (_aceFortify isEqualType []) then {
        private _aceFortifySide = _aceFortify param [1, west];
        if (_aceFortifySide isEqualType west) then {
            _aceFortify = [_aceFortify param [0, false], toLower str _aceFortifySide];
        };
    };
    createHashMapFromArray [
        ["id",              _object#IDX_OBJ_ID],
        ["type",            _object#IDX_OBJ_TYPE],
        ["position",        [_object#IDX_OBJ_POSITION] call _fnc_copy],
        ["vectorDirUp",     [_object#IDX_OBJ_VECTORDIRUP] call _fnc_copy],
        ["damage",          _object#IDX_OBJ_DAMAGE],
        ["fuel",            _object#IDX_OBJ_FUEL],
        ["turretWeapons",   [_object#IDX_OBJ_TURRETWEAPONS] call _fnc_copy],
        ["turretMagazines", [_object#IDX_OBJ_TURRETMAGS] call _fnc_copy],
        ["pylonLoadout",    [_object#IDX_OBJ_PYLONLOADOUT] call _fnc_copy],
        ["logistics",       [_object#IDX_OBJ_LOGISTICS] call _fnc_copy],
        ["attached",        [_object#IDX_OBJ_ATTACHED] call _fnc_copy],
        ["rackChannels",    [_object#IDX_OBJ_RACKCHANNELS] call _fnc_copy],
        ["aceCargo",        [_object#IDX_OBJ_ACECARGO] call _fnc_copy],
        ["inventory",       [_object#IDX_OBJ_INVENTORY] call _fnc_copy],
        ["aceFortify",      [_aceFortify] call _fnc_copy],
        ["aceMedical",      [_object#IDX_OBJ_ACEMEDICAL] call _fnc_copy],
        ["aceRepair",       [_object#IDX_OBJ_ACEREPAIR] call _fnc_copy],
        ["customName",      _object#IDX_OBJ_CUSTOMNAME]
    ]
};

private _playersHashmap = createHashMap;
{
    private _playerData = +(GVAR(dataNamespace) getVariable [_x, []]);
    if (count _playerData > 0) then {
        _playersHashmap set [_x, createHashMapFromArray [
            ["position",      [_playerData#0] call _fnc_copy],
            ["vehicleState",  [_playerData#1] call _fnc_copy],
            ["direction",     _playerData#2],
            ["animation",     _playerData#3],
            ["loadout",       [_playerData#4] call _fnc_copy],
            ["damage",        _playerData#5],
            ["aceMedical",    [_playerData#6] call _fnc_copy],
            ["earplugs",      _playerData#7],
            ["attachedItems", [_playerData#8] call _fnc_copy],
            ["radios",        [_playerData#9] call _fnc_copy],
            ["diveState",     if (count _playerData > 10) then {[_playerData#10] call _fnc_copy} else {[false]}]
        ]];
    };
} forEach _uids;

private _session = createHashMapFromArray [
    ["dateTime",       [GVAR(dataNamespace) getVariable [QGVAR(dateTime), []]] call _fnc_copy],
    ["deletedObjects", [GVAR(dataNamespace) getVariable [QGVAR(deletedObjects), []]] call _fnc_copy],
    ["mapMarkers",     [GVAR(dataNamespace) getVariable [QGVAR(mapMarkers), []]] call _fnc_copy],
    ["objects",        _objectHashmaps],
    ["players",        _playersHashmap]
];

{
    _x params ["_id"];
    _session set [_id, [GVAR(dataNamespace) getVariable [_id, []]] call _fnc_copy];
} forEach GVAR(serializers);

createHashMapFromArray [
    ["key",       GVAR(key)],
    ["sessionId", EGVAR(api,sessionId)],
    ["data",      _session],
    ["partial",   _partial]
]
