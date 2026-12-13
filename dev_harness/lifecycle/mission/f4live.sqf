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
    waitUntil { !isNil "uksf_persistence_playPending" && {!isNil "uksf_lifecycle_admitting"} };
    uksf_lifecycle_admitting = false;
    uksf_lifecycle_locked = false;
    uksf_lifecycle_loaded = true;
    uksf_persistence_loaded = true;
    private _respawnDelay = getMissionConfigValue ["respawnDelay", -1];
    ["h4-production-respawn", _respawnDelay isEqualTo 1, str _respawnDelay] call _fnc_set;

    private _heldUntil = diag_tickTime + 90;
    waitUntil { diag_tickTime >= _heldUntil || {uksf_persistence_playPending isNotEqualTo []} };
    private _pending = uksf_persistence_playPending param [0, ["", -1]];
    private _heldUid = _pending#0;
    private _heldOwner = _pending#1;
    private _heldUnit = call _fnc_player;
    ["h4-held", _heldUid isNotEqualTo "" && {!alive _heldUnit}, format ["%1 %2 %3", _heldUid, _heldOwner, alive _heldUnit]] call _fnc_set;
    diag_log text "[LC-TEST] NEED reconnect-pending";
    private _replacedUntil = diag_tickTime + 20;
    waitUntil {
        diag_tickTime >= _replacedUntil || {
            (uksf_persistence_playPending findIf {_x#0 isEqualTo _heldUid && {_x#1 isNotEqualTo _heldOwner}}) >= 0
        }
    };
    private _replaced = uksf_persistence_playPending select {_x#0 isEqualTo _heldUid};
    private _newOwner = (_replaced param [0, ["", -1]])#1;
    ["h4-pending-replaced", count _replaced == 1 && {_newOwner isNotEqualTo _heldOwner}, str _replaced] call _fnc_set;
    uksf_lifecycle_admitting = true;
    private _admitUntil = diag_tickTime + 20;
    waitUntil { diag_tickTime >= _admitUntil || {alive (call _fnc_player)} };
    private _owners = missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap];
    private _admittedOwner = _owners getOrDefault [_heldUid, -1];
    ["h4-pending-release", alive (call _fnc_player) && {_admittedOwner isEqualTo _newOwner}, format ["%1 %2", _admittedOwner, _newOwner]] call _fnc_set;

    uksf_lifecycle_admitting = false;
    diag_log text "[LC-TEST] NEED reconnect-admitted";
    private _returnUntil = diag_tickTime + 90;
    waitUntil { diag_tickTime >= _returnUntil || {uksf_persistence_playPending isNotEqualTo []} };
    uksf_lifecycle_admitting = true;
    private _returnAdmit = diag_tickTime + 20;
    waitUntil { diag_tickTime >= _returnAdmit || {alive (call _fnc_player)} };
    private _returnOwners = missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap];
    private _returnOwner = _returnOwners getOrDefault [_heldUid, -1];
    private _returnPending = uksf_persistence_playPending select {_x#0 isEqualTo _heldUid};
    ["h4-reconnect-admitted", alive (call _fnc_player) && {_returnOwner isNotEqualTo _admittedOwner} && {_returnPending isEqualTo []}, format ["%1 %2", _returnOwner, _admittedOwner]] call _fnc_set;
    uksf_lifecycle_members = [] call {
        private _members = [];
        {
            if ((getPlayerUID _x) in uksf_persistence_admittedUids) then {
                _members pushBack [getPlayerUID _x, owner _x, "player"];
            };
        } forEach allPlayers;
        _members
    };
    ["h4-frozen-new-owner", (uksf_lifecycle_members findIf {_x#0 isEqualTo _heldUid && {_x#1 isEqualTo _returnOwner}}) >= 0, str uksf_lifecycle_members] call _fnc_set;

    private _hc = (allPlayers select {_x isKindOf "HeadlessClient_F"}) param [0, objNull];
    if (!isNull _hc) then {
        [getPlayerUID _hc, owner _hc] call uksf_persistence_fnc_decidePlay;
    };
    private _hcUid = if (isNull _hc) then {""} else {getPlayerUID _hc};
    uksf_lifecycle_locked = true;
    uksf_lifecycle_admitting = false;
    diag_log text "[LC-TEST] NEED join-locked";
    private _joinUntil = diag_tickTime + 90;
    waitUntil {
        diag_tickTime >= _joinUntil || {uksf_persistence_playPending isNotEqualTo []} || {
            (missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap]) getOrDefault [_heldUid, -1] isNotEqualTo _returnOwner
        }
    };
    private _kickUntil = diag_tickTime + 25;
    waitUntil { diag_tickTime >= _kickUntil || {uksf_persistence_playPending isEqualTo [] && {uksf_persistence_playDecided find _heldUid >= 0}} };
    private _kickOwners = missionNamespace getVariable ["uksf_persistence_playOwners", createHashMap];
    private _kickOwner = _kickOwners getOrDefault [_heldUid, -1];
    ["h4-lock-kick", _kickOwner isNotEqualTo _returnOwner && {_heldUid in uksf_persistence_playDecided}, format ["%1 %2", _kickOwner, _returnOwner]] call _fnc_set;
    ["h4-lock-other-remains", _hcUid isNotEqualTo "" && {_hcUid in uksf_persistence_admittedUids}, format ["%1 %2", _hcUid, uksf_persistence_admittedUids]] call _fnc_set;

    { _checks set [_x, [false, "missing"]] } forEach ([
        "h4-production-respawn", "h4-held", "h4-pending-replaced", "h4-pending-release",
        "h4-reconnect-admitted", "h4-frozen-new-owner", "h4-lock-kick", "h4-lock-other-remains"
    ] select {!(_x in keys _checks)});
    private _failed = keys _checks select {!((_checks get _x)#0)};
    diag_log text format ["[LC-TEST] DONE %1 %2", count _failed, _failed joinString ","];
};
