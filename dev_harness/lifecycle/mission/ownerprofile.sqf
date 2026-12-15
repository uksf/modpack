lc_fnc_ownerProfileReport = {
    private _units = (missionNamespace getVariable ["lc_ownerObjects", []]) select {local _x && {alive _x}};
    private _men = _units select {_x isKindOf "CAManBase"};
    private _loops = 20;
    private _fields = [];
    private _started = diag_tickTime;
    for "_i" from 1 to _loops do {
        { _fields pushBack ([_x, 0] call uksf_telemetry_fnc_captureFields) } forEach _men;
    };
    diag_log text format ["[LCPROFILE] %1 fields %2 %3", lc_ownerRole, count _fields, diag_tickTime - _started];
    _started = diag_tickTime;
    { [_x, true] call uksf_telemetry_fnc_captureCompare } forEach _fields;
    diag_log text format ["[LCPROFILE] %1 compare %2 %3", lc_ownerRole, count _fields, diag_tickTime - _started];
    _started = diag_tickTime;
    for "_i" from 1 to count _fields do {call uksf_telemetry_fnc_captureStamp};
    diag_log text format ["[LCPROFILE] %1 stamp %2 %3", lc_ownerRole, count _fields, diag_tickTime - _started];
    _started = diag_tickTime;
    for "_i" from 1 to _loops do {
        { [_x] call uksf_telemetry_fnc_captureOwn } forEach _men;
    };
    diag_log text format ["[LCPROFILE] %1 own %2 %3", lc_ownerRole, count _fields, diag_tickTime - _started];
};
