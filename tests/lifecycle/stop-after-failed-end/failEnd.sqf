["uksf_lifecycle_phase", {
    params ["_phase"];
    if (_phase isNotEqualTo "close" || {uksf_lifecycle_goal isNotEqualTo "end"}) exitWith {};
    uksf_lifecycle_phaseToken = uksf_lifecycle_phaseToken + 1;
    uksf_lifecycle_locked = true;
    diag_log text "[SFE] end failed";
}] call CBA_fnc_addEventHandler;
["end"] call uksf_lifecycle_fnc_request;
true
