["uksf_lifecycle_phase", {
    params ["_phase", "", "_goal"];
    if (_phase isNotEqualTo "close" || {_goal isNotEqualTo "end"}) exitWith {};
    uksf_lifecycle_phase = "failedEnd";
    uksf_lifecycle_locked = true;
    diag_log text "[SFE] end failed";
}] call CBA_fnc_addEventHandler;
["end"] call uksf_lifecycle_fnc_request;
true
