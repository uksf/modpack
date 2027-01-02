params ["", "", "_payload"];
sfe_goal = _payload;
["uksf_lifecycle_phase", {
    params ["_phase", "", "_goal"];
    if (_phase isNotEqualTo "close" || {_goal isNotEqualTo sfe_goal}) exitWith {};
    uksf_lifecycle_phase = "failedCommand";
    uksf_lifecycle_locked = true;
    diag_log text format ["[SFE] %1 failed", _goal];
}] call CBA_fnc_addEventHandler;
[sfe_goal] call uksf_lifecycle_fnc_request;
true
