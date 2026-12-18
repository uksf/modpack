#include "script_component.hpp"
/*
    Author:
        UKSF

    Description:
        Write a unit's carried equipment while the loadouts area is on, on the machine that owns and samples the unit.
        The unit is its net id, as on other entity rows. Each class is also written as kind 25. An item class is resolved in one order, CfgMagazines then CfgGlasses then CfgWeapons, shared by facewear and cargo.
        Nothing is written while capture is paused, the loadouts area is off, the unit is dead, or this machine does not sample the unit.
        Kind 47 is a full snapshot. Its fields are the net id, then ten slot strings:
            0 primary weapon, 1 launcher, 2 handgun, 3 uniform, 4 vest, 5 backpack, 6 headgear, 7 facewear, 8 binocular, 9 assigned items.
        A non-empty weapon class in slot 0, 1 or 2 means that weapon is carried. An empty string means it is not.
        A weapon slot is class|muzzle|pointer|optic|magazine|grenade magazine|bipod. Empty trailing parts are omitted. Magazine round counts are omitted.
        A container slot is the container class, or class;item*count,item*count. Counts of the same entry are merged. Round counts are omitted.
        A weapon inside a container is an item written as a weapon slot that always holds at least one |, such as hgun_P07_F|*1 or hgun_P07_F|muzzle_snds_L|||16Rnd_9x21_Mag*1.
        Headgear and facewear are the class, or empty. Assigned items keep empty positions, joined by |.
        Kind 48 is a player delta. Its fields are the net id, then pairs of slot index and the new slot string.
        Only slots that differ from the last written state, snapshot or delta, are included. An empty string clears that slot.
        The first write for a unit on this machine is a snapshot, taken at enrolment for a newly spawned unit. A later check writes a player delta when the live loadout differs from that state. A player also gets a snapshot when 600 seconds have passed since its last one. An identical snapshot for the same unit within one second is not written again.
        Switching the loadouts area on raises a generation: the next check of each sampled unit writes a snapshot when its loadout differs from the last written state, and nothing when it matches. AI units get no deltas.

    Parameter(s):
        0: Unit <OBJECT>
        1: Mode, "check" or "delta" <STRING> (Optional, default "check")
        2: Loadout from the player event, or [] to read it <ARRAY> (Optional)
        3: UTC stamp <ARRAY> (Optional)

    Return Value:
        None

    Example:
        [player, "check"] call uksf_telemetry_fnc_captureLoadout
        Kind 47 fields: "2:3", "arifle_MX_F|||optic_Aco|30Rnd_65x39_caseless_mag", "", "hgun_P07_F||||16Rnd_9x21_Mag", "U_B_CombatUniform_mcam;FirstAidKit*1,30Rnd_65x39_caseless_mag*2", "V_PlateCarrier1_rgr", "B_AssaultPack_mcamo;hgun_P07_F|muzzle_snds_L|||16Rnd_9x21_Mag*1", "H_HelmetB", "G_Combat", "Binocular", "ItemMap||ItemRadio|ItemCompass|ItemWatch|"
        Kind 48 fields: "2:3", 6, "H_Cap_red"
*/
params ["_unit", ["_mode", "check"], ["_loadout", []], ["_stamp", []]];

if (!GVAR(captureActive) || {GVAR(capturePaused)} || {"loadouts" in GVAR(disabledAreas)}) exitWith {};
if (isNull _unit || {!local _unit} || {!alive _unit} || {(_unit getVariable [QGVAR(captureSerial), -1]) < 0} || {!(_unit isKindOf "CAManBase")} || {_unit isKindOf "HeadlessClient_F"}) exitWith {};

private _player = isPlayer _unit;
if (_mode isEqualTo "delta" && {!_player}) exitWith {};
private _baseline = _unit getVariable QGVAR(loadout);
private _reconcile = (_unit getVariable [QGVAR(loadoutGeneration), -1]) < GVAR(loadoutGeneration);
private _keyframe = _mode isEqualTo "check" && {_player} && {diag_tickTime >= (_unit getVariable [QGVAR(loadoutSnapshotTime), 0]) + 600};
if (_mode isEqualTo "check" && {!_player} && {!isNil {_baseline}} && {!_reconcile}) exitWith {};
private _id = netId _unit;
if (_id isEqualTo "") exitWith {};

COST_START

if (_loadout isEqualTo []) then {_loadout = getUnitLoadout _unit};
if !(_loadout isEqualType []) exitWith {};

private _fnc_class = {
    params ["_class", "_root"];
    if (_class isEqualTo "") exitWith {};
    [_class, _root, _stamp] call FUNC(captureClass);
};

private _fnc_itemRoot = {
    params ["_class"];
    if (isClass (configFile >> "CfgMagazines" >> _class)) exitWith {"CfgMagazines"};
    if (isClass (configFile >> "CfgGlasses" >> _class)) exitWith {"CfgGlasses"};
    "CfgWeapons"
};

private _fnc_repeat = {
    params ["_id", "_encoded"];
    private _recent = GVAR(loadoutRecent) getOrDefault [_id, []];
    _recent isNotEqualTo [] && {_encoded isEqualTo (_recent select 0)} && {diag_tickTime - (_recent select 1) < 1}
};

private _fnc_weapon = {
    params ["_weapon", ["_nested", false]];
    if !(_weapon isEqualType []) exitWith {""};
    if (_weapon isEqualTo []) exitWith {""};
    private _class = _weapon param [0, ""];
    if !(_class isEqualType "") exitWith {""};
    if (_class isEqualTo "") exitWith {""};
    private _primaryMag = _weapon param [4, []];
    private _grenadeMag = _weapon param [5, []];
    private _parts = [
        _class,
        _weapon param [1, ""],
        _weapon param [2, ""],
        _weapon param [3, ""],
        if (_primaryMag isEqualType []) then {_primaryMag param [0, ""]} else {""},
        if (_grenadeMag isEqualType []) then {_grenadeMag param [0, ""]} else {""},
        _weapon param [6, ""]
    ];
    [_class, "CfgWeapons"] call _fnc_class;
    {
        if (_x isNotEqualTo "") then {[_x, "CfgWeapons"] call _fnc_class};
    } forEach [_parts select 1, _parts select 2, _parts select 3, _parts select 6];
    {
        if (_x isNotEqualTo "") then {[_x, "CfgMagazines"] call _fnc_class};
    } forEach [_parts select 4, _parts select 5];
    private _minimum = [1, 2] select _nested;
    while {count _parts > _minimum && {(_parts select -1) isEqualTo ""}} do {
        _parts deleteAt (count _parts - 1);
    };
    _parts joinString "|"
};

private _fnc_container = {
    params ["_container", "_root"];
    if !(_container isEqualType []) exitWith {""};
    if (_container isEqualTo []) exitWith {""};
    private _class = _container param [0, ""];
    if !(_class isEqualType "") exitWith {""};
    if (_class isEqualTo "") exitWith {""};
    [_class, _root] call _fnc_class;
    private _counts = createHashMap;
    private _order = [];
    {
        if (_x isEqualType [] && {count _x > 0}) then {
            private _item = _x param [0, ""];
            private _count = _x param [1, 0];
            if (_item isEqualType []) then {
                _item = [_item, true] call _fnc_weapon;
            } else {
                if (_item isEqualType "" && {_item isNotEqualTo ""}) then {
                    [_item, [_item] call _fnc_itemRoot] call _fnc_class;
                };
            };
            if (_item isEqualType "" && {_item isNotEqualTo ""} && {_count isEqualType 0} && {_count > 0}) then {
                _order pushBackUnique _item;
                _counts set [_item, (_counts getOrDefault [_item, 0]) + _count];
            };
        };
    } forEach (_container param [1, []]);
    if (_order isEqualTo []) exitWith {_class};
    _class + ";" + ((_order apply {format ["%1*%2", _x, _counts get _x]}) joinString ",")
};

private _headgear = _loadout param [6, ""];
private _facewear = _loadout param [7, ""];
if !(_headgear isEqualType "") then {_headgear = ""};
if !(_facewear isEqualType "") then {_facewear = ""};
[_headgear, "CfgWeapons"] call _fnc_class;
[_facewear, [_facewear] call _fnc_itemRoot] call _fnc_class;
private _linked = _loadout param [9, []];
if !(_linked isEqualType []) then {_linked = []};
private _linkedText = (_linked apply {
    if (_x isEqualType "") then {
        [_x, "CfgWeapons"] call _fnc_class;
        _x
    } else {
        ""
    };
}) joinString "|";

private _encoded = [
    [_loadout param [0, []]] call _fnc_weapon,
    [_loadout param [1, []]] call _fnc_weapon,
    [_loadout param [2, []]] call _fnc_weapon,
    [_loadout param [3, []], "CfgWeapons"] call _fnc_container,
    [_loadout param [4, []], "CfgWeapons"] call _fnc_container,
    [_loadout param [5, []], "CfgVehicles"] call _fnc_container,
    _headgear,
    _facewear,
    [_loadout param [8, []]] call _fnc_weapon,
    _linkedText
];

_unit setVariable [QGVAR(loadoutGeneration), GVAR(loadoutGeneration)];
if (isNil {_baseline} || {_keyframe} || {_reconcile && {_encoded isNotEqualTo _baseline}}) then {
    private _repeat = isNil {_baseline} && {[_id, _encoded] call _fnc_repeat};
    if (_repeat isEqualTo false) then {
        [47, [_id] + _encoded, _stamp] call FUNC(eventEmit);
        GVAR(loadoutRecent) set [_id, [_encoded, diag_tickTime]];
    };
    _unit setVariable [QGVAR(loadout), _encoded];
    _unit setVariable [QGVAR(loadoutSnapshotTime), diag_tickTime];
} else {
    private _fields = [_id];
    {
        if (_x isNotEqualTo (_baseline param [_forEachIndex, ""])) then {
            _fields pushBack _forEachIndex;
            _fields pushBack _x;
        };
    } forEach _encoded;
    if (count _fields > 1) then {
        [48, _fields, _stamp] call FUNC(eventEmit);
        _unit setVariable [QGVAR(loadout), _encoded];
    };
};

COST_END("loadouts")
