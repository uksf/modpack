lc_profileData = createHashMap;
{
    private _name = _x;
    private _function = format ["uksf_telemetry_fnc_%1", _name];
    missionNamespace setVariable [format ["lc_profileOriginal_%1", _name], missionNamespace getVariable _function];
    missionNamespace setVariable [_function, compile format ['
        private _started = diag_tickTime;
        private _result = _this call lc_profileOriginal_%1;
        private _key = lc_ownerWindow + ":%1";
        private _row = lc_profileData getOrDefault [_key, [0, 0]];
        _row set [0, (_row select 0) + 1];
        _row set [1, (_row select 1) + diag_tickTime - _started];
        lc_profileData set [_key, _row];
        _result
    ', _name]];
} forEach ["captureFrame", "captureEntry", "captureFields", "captureCompare", "captureSample", "captureMounted", "captureAdopt", "captureStamp"];
lc_fnc_ownerProfileReport = {
    {
        diag_log text format ["[LCPROFILE] %1 %2 %3", lc_ownerRole, _x, str (lc_profileData get _x)];
    } forEach (keys lc_profileData);
};
