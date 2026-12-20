params ["_run", "_case", "_payload"];
private _admissions = missionNamespace getVariable ["uksf_lifecycle_admissions", createHashMap];
private _players = allPlayers select {
    !(_x isKindOf "HeadlessClient_F")
    && {((getPlayerUID _x) select [0, 2]) isEqualTo "HC"}
};
(_players findIf {
    private _uid = getPlayerUID _x;
    private _entry = _admissions getOrDefault [_uid, []];
    (_entry param [1, false]) && {[_x, _uid] call uksf_lifecycle_fnc_inPlay}
}) >= 0
