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
    private _fnc_pendingOwner = {
        params ["_uid"];
        private _rows = uksf_persistence_playPending select {_x#0 isEqualTo _uid};
        if (_rows isEqualTo []) then {-1} else {(_rows#0)#1}
    };
    waitUntil { !isNil "uksf_persistence_playPending" && {!isNil "uksf_lifecycle_admitting"} };
    uksf_lifecycle_admitting = false;
    uksf_lifecycle_locked = false;
    uksf_lifecycle_loaded = true;
    uksf_persistence_loaded = true;
    ["h4-production-respawn", (getMissionConfigValue ["respawnDelay", -1]) isEqualTo 1, str (getMissionConfigValue ["respawnDelay", -1])] call _fnc_set;

    private _heldUntil = diag_tickTime + 120;
    waitUntil { diag_tickTime >= _heldUntil || {uksf_persistence_playPending isNotEqualTo []} };
    private _pending = uksf_persistence_playPending param [0, ["", -1]];
    private _uid = _pending#0;
    private _firstOwner = _pending#1;
    ["h4-pending-kept", _uid isNotEqualTo "" && {_firstOwner >= 0}, format ["%1 %2", _uid, _firstOwner]] call _fnc_set;
    diag_log text "[LC-TEST] NEED reconnect-replaced";
    private _replacedUntil = diag_tickTime + 180;
    waitUntil { diag_tickTime >= _replacedUntil || {([_uid] call _fnc_pendingOwner) isNotEqualTo _firstOwner && {([_uid] call _fnc_pendingOwner) >= 0}} };
    private _replacedOwner = [_uid] call _fnc_pendingOwner;
    ["h4-pending-replaced", _replacedOwner >= 0 && {_replacedOwner isNotEqualTo _firstOwner}, format ["%1 %2", _firstOwner, _replacedOwner]] call _fnc_set;

    uksf_lifecycle_admitting = true;
    private _releaseUntil = diag_tickTime + 30;
    waitUntil { diag_tickTime >= _releaseUntil || {alive (call _fnc_player) && {owner (call _fnc_player) isEqualTo _replacedOwner}} };
    private _released = call _fnc_player;
    private _owners = missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap];
    private _releasedOwner = if (isNull _released) then {-1} else {owner _released};
    ["h4-pending-release", alive _released && {_releasedOwner isEqualTo _replacedOwner} && {(_owners getOrDefault [_uid, _releasedOwner]) isEqualTo _replacedOwner}, format ["%1 %2", _releasedOwner, _replacedOwner]] call _fnc_set;

    diag_log text "[LC-TEST] NEED reconnect-admitted";
    private _returnUntil = diag_tickTime + 180;
    waitUntil { diag_tickTime >= _returnUntil || {alive (call _fnc_player) && {owner (call _fnc_player) isNotEqualTo _replacedOwner} && {(call _fnc_player) getVariable ["uksf_persistence_admitted", false]}} };
    private _returned = call _fnc_player;
    private _returnOwner = if (isNull _returned) then {-1} else {owner _returned};
    private _returnOwners = missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap];
    ["h4-reconnect-admitted", alive _returned && {_returned getVariable ["uksf_persistence_admitted", false]} && {_returnOwner isNotEqualTo _replacedOwner} && {(_returnOwners getOrDefault [_uid, _returnOwner]) isEqualTo _returnOwner}, format ["%1 %2", _returnOwner, _replacedOwner]] call _fnc_set;
    uksf_lifecycle_members = [[_uid, _returnOwner, "player"]];
    ["h4-frozen-new-owner", _returnOwner isEqualTo (uksf_lifecycle_members#0#1), str uksf_lifecycle_members] call _fnc_set;

    private _hc = (allPlayers select {_x isKindOf "HeadlessClient_F"}) param [0, objNull];
    private _hcUid = if (isNull _hc) then {""} else {getPlayerUID _hc};
    if (_hcUid isNotEqualTo "") then {
        [_hcUid, owner _hc] call uksf_persistence_fnc_decidePlay;
    };
    uksf_lifecycle_locked = true;
    uksf_lifecycle_admitting = false;
    diag_log text "[LC-TEST] NEED join-locked";
    private _lockedUntil = diag_tickTime + 180;
    waitUntil { diag_tickTime >= _lockedUntil || {_uid in uksf_persistence_playDecided && {([_uid] call _fnc_pendingOwner) < 0}} };
    ["h4-lock-kick", _uid in uksf_persistence_playDecided && {([_uid] call _fnc_pendingOwner) < 0}, format ["%1 %2", [_uid] call _fnc_pendingOwner, uksf_persistence_playDecided]] call _fnc_set;
    ["h4-lock-other-remains", _hcUid isNotEqualTo "" && {_hcUid in uksf_persistence_admittedUids}, format ["%1 %2", _hcUid, uksf_persistence_admittedUids]] call _fnc_set;

    { _checks set [_x, [false, "missing"]] } forEach ([
        "h4-production-respawn", "h4-pending-kept", "h4-pending-replaced", "h4-pending-release",
        "h4-reconnect-admitted", "h4-frozen-new-owner", "h4-lock-kick", "h4-lock-other-remains"
    ] select {!(_x in keys _checks)});
    private _failed = keys _checks select {!((_checks get _x)#0)};
    diag_log text format ["[LC-TEST] DONE %1 %2", count _failed, _failed joinString ","];
};
