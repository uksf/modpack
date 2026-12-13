if (!isServer) exitWith {};

[] spawn {
    private _checks = createHashMap;
    private _fnc_set = {
        params ["_name", "_pass", "_detail"];
        _checks set [_name, [_pass, _detail]];
        diag_log text format ["[LC-TEST] %1 %2 %3", _name, _pass, _detail];
    };
    private _fnc_player = {
        (allPlayers select {!(_x isKindOf "HeadlessClient_F")}) param [0, objNull]
    };
    private _fnc_ownerOf = {
        private _unit = call _fnc_player;
        if (isNull _unit) then {-1} else {owner _unit}
    };
    private _fnc_pendingOwner = {
        params ["_uid"];
        private _rows = uksf_persistence_playPending select {_x#0 isEqualTo _uid};
        if (_rows isEqualTo []) then {-1} else {(_rows#0)#1}
    };
    private _fnc_controls = {
        params ["_owner"];
        private _unit = call _fnc_player;
        _owner > 2 && {!isNull _unit} && {alive _unit} && {owner _unit isEqualTo _owner} && {_unit getVariable ["uksf_persistence_admitted", false]}
    };
    private _fnc_until = {
        params ["_seconds", "_condition"];
        private _until = diag_tickTime + _seconds;
        waitUntil { diag_tickTime >= _until || {call _condition} };
    };

    waitUntil { !isNil "uksf_persistence_playPending" && {!isNil "uksf_lifecycle_admitting"} };
    uksf_persistence_loaded = true;
    uksf_lifecycle_admitting = false;
    uksf_lifecycle_locked = false;
    ["h4-production-respawn", (getMissionConfigValue ["respawnDelay", -1]) isEqualTo 1, str (getMissionConfigValue ["respawnDelay", -1])] call _fnc_set;

    [180, {uksf_persistence_playPending isNotEqualTo []}] call _fnc_until;
    private _pending = uksf_persistence_playPending param [0, ["", -1]];
    _pending params ["_uid", "_firstOwner"];
    private _heldUnit = call _fnc_player;
    ["h4-first-held", _uid isNotEqualTo "" && {_firstOwner >= 0} && {!(_uid in uksf_persistence_admittedUids)} && {!(_heldUnit getVariable ["uksf_persistence_admitted", false])}, format ["%1 %2 %3", _uid, _firstOwner, uksf_persistence_admittedUids]] call _fnc_set;
    call uksf_lifecycle_fnc_loaded;
    [30, {[_firstOwner] call _fnc_controls}] call _fnc_until;
    ["h4-first-release", ([_firstOwner] call _fnc_controls) && {(uksf_persistence_playOwners getOrDefault [_uid, -1]) isEqualTo _firstOwner}, format ["%1 %2 %3", call _fnc_ownerOf, _firstOwner, uksf_persistence_playOwners getOrDefault [_uid, -1]]] call _fnc_set;

    diag_log text "[LC-TEST] NEED reconnect-admitted";
    [240, {(call _fnc_ownerOf) >= 0 && {(call _fnc_ownerOf) isNotEqualTo _firstOwner} && {[call _fnc_ownerOf] call _fnc_controls}}] call _fnc_until;
    private _admittedOwner = call _fnc_ownerOf;
    ["h4-reconnect-admitted", _admittedOwner isNotEqualTo _firstOwner && {[_admittedOwner] call _fnc_controls} && {(uksf_persistence_playOwners getOrDefault [_uid, -1]) isEqualTo _admittedOwner} && {([_uid] call _fnc_pendingOwner) < 0}, format ["%1 %2 %3", _admittedOwner, _firstOwner, uksf_persistence_playOwners getOrDefault [_uid, -1]]] call _fnc_set;

    uksf_lifecycle_admitting = false;
    diag_log text "[LC-TEST] NEED reconnect-pending";
    [240, {([_uid] call _fnc_pendingOwner) >= 0 && {([_uid] call _fnc_pendingOwner) isNotEqualTo _admittedOwner}}] call _fnc_until;
    private _pendingOwner = [_uid] call _fnc_pendingOwner;
    ["h4-pending-replaced", _pendingOwner >= 0 && {_pendingOwner isNotEqualTo _admittedOwner} && {count (uksf_persistence_playPending select {_x#0 isEqualTo _uid}) == 1} && {!(_uid in uksf_persistence_admittedUids)}, format ["%1 %2 %3", _admittedOwner, _pendingOwner, uksf_persistence_playPending]] call _fnc_set;
    call uksf_lifecycle_fnc_loaded;
    [30, {[_pendingOwner] call _fnc_controls}] call _fnc_until;
    ["h4-pending-release", ([_pendingOwner] call _fnc_controls) && {(uksf_persistence_playOwners getOrDefault [_uid, -1]) isEqualTo _pendingOwner} && {([_uid] call _fnc_pendingOwner) < 0}, format ["%1 %2", call _fnc_ownerOf, _pendingOwner]] call _fnc_set;

    private _hc = (allPlayers select {_x isKindOf "HeadlessClient_F"}) param [0, objNull];
    private _hcUid = if (isNull _hc) then {""} else {getPlayerUID _hc};
    if (_hcUid isNotEqualTo "") then {
        [_hcUid, owner _hc] call uksf_persistence_fnc_decidePlay;
    };
    uksf_lifecycle_participants pushBackUnique "lc_probe";
    uksf_lifecycle_deadlines = createHashMapFromArray [["freeze", 900]];
    ["freeze"] call uksf_lifecycle_fnc_phase;
    private _frozen = +uksf_lifecycle_members;
    ["h4-frozen-new-owner", (_frozen findIf {_x isEqualTo [_uid, _pendingOwner, "player"]}) >= 0 && {(_frozen findIf {_x#0 isEqualTo _uid && {_x#2 isEqualTo "player"} && {_x#1 isNotEqualTo _pendingOwner}}) < 0}, str _frozen] call _fnc_set;

    uksf_lifecycle_locked = true;
    diag_log text "[LC-TEST] NEED join-locked";
    [240, {_uid in uksf_persistence_playDecided && {(uksf_persistence_playOwners getOrDefault [_uid, -1]) isNotEqualTo _pendingOwner} && {(uksf_persistence_playOwners getOrDefault [_uid, -1]) >= 0}}] call _fnc_until;
    private _lockedOwner = uksf_persistence_playOwners getOrDefault [_uid, -1];
    ["h4-lock-kick", _lockedOwner >= 0 && {_lockedOwner isNotEqualTo _pendingOwner} && {!(_uid in uksf_persistence_admittedUids)} && {([_uid] call _fnc_pendingOwner) < 0}, format ["%1 %2 %3", _lockedOwner, _pendingOwner, uksf_persistence_admittedUids]] call _fnc_set;
    ["h4-lock-other-remains", _hcUid isNotEqualTo "" && {_hcUid in uksf_persistence_admittedUids} && {!isNull _hc}, format ["%1 %2", _hcUid, uksf_persistence_admittedUids]] call _fnc_set;
    ["h4-frozen-unchanged", uksf_lifecycle_members isEqualTo _frozen, str uksf_lifecycle_members] call _fnc_set;

    { _checks set [_x, [false, "missing"]] } forEach ([
        "h4-production-respawn", "h4-first-held", "h4-first-release", "h4-reconnect-admitted", "h4-pending-replaced",
        "h4-pending-release", "h4-frozen-new-owner", "h4-lock-kick", "h4-lock-other-remains", "h4-frozen-unchanged"
    ] select {!(_x in keys _checks)});
    private _failed = keys _checks select {!((_checks get _x)#0)};
    diag_log text format ["[LC-TEST] DONE %1 %2", count _failed, _failed joinString ","];
};
