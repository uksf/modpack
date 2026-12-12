private _role = if (isServer) then {"server"} else {"hc"};
if (isServer) then {
    waitUntil {sleep 1; count (missionNamespace getVariable ["lc_hcNamesReady", []]) >= 1 && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]}};
    private _clients = (entities "HeadlessClient_F") select {isPlayer _x};
    private _headlessOwner = owner (_clients select 0);
    private _west = createGroup west;
    private _east = createGroup east;
    {_x setVariable ["acex_headless_blacklist", true, true]} forEach [_west, _east];
    private _units = [];
    {
        _x params ["_group", "_class", "_base"];
        for "_index" from 0 to 5 do {
            private _unit = _group createUnit [_class, _base vectorAdd [_index * 2, 0, 0], [], 0, "NONE"];
            _unit allowDamage false;
            _unit disableAI "TARGET";
            _unit disableAI "AUTOTARGET";
            _units pushBack _unit;
        };
    } forEach [[_west, "B_Soldier_F", [14620, 16820, 0]], [_east, "O_Soldier_F", [14620, 16860, 0]]];
    _east setGroupOwner _headlessOwner;
    private _deadline = diag_tickTime + 30;
    waitUntil {sleep 0.5; groupOwner _east == _headlessOwner || {diag_tickTime > _deadline}};
    diag_log format ["[STILLCOMBAT] owners west=%1 east=%2 expected=%3", groupOwner _west, groupOwner _east, _headlessOwner];
    missionNamespace setVariable ["lc_stillCombatUnits", _units, true];
    sleep 20;
    missionNamespace setVariable ["lc_stillCombatStart", true, true];
    _west setCombatMode "RED";
    _east setCombatMode "RED";
};
waitUntil {sleep 0.5; !isNil "lc_stillCombatUnits" && {missionNamespace getVariable ["uksf_telemetry_captureActive", false]}};
private _owned = lc_stillCombatUnits select {local _x};
lc_stillCombatShots = 0;
{
    private _handlers = _x getVariable ["uksf_telemetry_captureHandlers", []];
    diag_log format ["[STILLCOMBAT] tracked role=%1 id=%2 tracked=%3 firedHandler=%4", _role, netId _x, _x getVariable ["uksf_telemetry_captureTracked", false], _handlers findIf {(_x select 0) == "FiredMan"} >= 0];
    _x addEventHandler ["FiredMan", {
        params ["_unit"];
        lc_stillCombatShots = lc_stillCombatShots + 1;
        diag_log format ["[STILLCOMBAT] shot id=%1 active=%2", netId _unit, missionNamespace getVariable ["uksf_telemetry_captureActive", false]];
    }];
} forEach _owned;
waitUntil {sleep 0.5; missionNamespace getVariable ["lc_stillCombatStart", false]};
if (isServer && {_owned isNotEqualTo []}) then {
    private _shooter = _owned select 0;
    _shooter addMagazine "HandGrenade";
    _shooter addMagazine "1Rnd_HE_Grenade_shell";
    _shooter addWeapon "arifle_MX_GL_F";
    _shooter selectWeapon "arifle_MX_GL_F";
    sleep 1;
    private _before = lc_stillCombatShots;
    _shooter forceWeaponFire ["arifle_MX_GL_F", "EGLM"];
    sleep 1;
    diag_log format ["[STILLCOMBAT] forced EGLM shots=%1", lc_stillCombatShots - _before];
    _before = lc_stillCombatShots;
    _shooter fire ["arifle_MX_GL_F", "EGLM", "1Rnd_HE_Grenade_shell"];
    sleep 1;
    diag_log format ["[STILLCOMBAT] fire EGLM shots=%1", lc_stillCombatShots - _before];
    _shooter selectWeapon "Throw";
    _before = lc_stillCombatShots;
    _shooter forceWeaponFire ["Throw", "HandGrenadeMuzzle"];
    sleep 1;
    diag_log format ["[STILLCOMBAT] forced grenade shots=%1", lc_stillCombatShots - _before];
    _shooter selectWeapon "arifle_MX_GL_F";
};
{
    private _unit = _x;
    private _enemies = lc_stillCombatUnits select {side group _x != side group _unit};
    _unit enableAI "TARGET";
    _unit enableAI "AUTOTARGET";
    {_unit reveal [_x, 4]} forEach _enemies;
    _unit doTarget (_enemies select 0);
    _unit doFire (_enemies select 0);
} forEach _owned;
sleep 60;
isNil {
    {_x disableAI "TARGET"; _x disableAI "AUTOTARGET"} forEach _owned;
    call uksf_telemetry_fnc_captureStop;
    diag_log format ["[STILLCOMBAT] result role=%1 owner=%2 units=%3 shots=%4", _role, clientOwner, count _owned, lc_stillCombatShots];
};
private _seal = "uksf" callExtension ["telemetrySeal", []];
diag_log format ["[STILLCOMBAT] seal role=%1 result=%2", _role, _seal];
