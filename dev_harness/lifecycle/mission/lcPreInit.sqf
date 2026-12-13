call compile preprocessFileLineNumbers "settings.sqf";
diag_log text format ["[LC] preInit f4live=%1 f4save=%2 s11=%3", missionNamespace getVariable ["lc_f4live", false], missionNamespace getVariable ["lc_f4save", false], missionNamespace getVariable ["lc_s11", false]];

if (missionNamespace getVariable ["lc_captureSpec", false]) then {
    createMarker ["cap_spec_existing", [14600, 16700]];
    "cap_spec_existing" setMarkerType "mil_dot";
    "cap_spec_existing" setMarkerText "existing";
};

if (missionNamespace getVariable ["lc_l5", ""] isNotEqualTo "") then {
    call compile preprocessFileLineNumbers "l5.sqf";
};

if (missionNamespace getVariable ["lc_s11", false]) then {
    call compile preprocessFileLineNumbers "s11.sqf";
};

if (missionNamespace getVariable ["lc_f3", false]) then {
    call compile preprocessFileLineNumbers "f3.sqf";
};

if (missionNamespace getVariable ["lc_f3live", false]) then {
    call compile preprocessFileLineNumbers "f3live.sqf";
};

if (missionNamespace getVariable ["lc_f4", false]) then {
    call compile preprocessFileLineNumbers "f4.sqf";
};

if (missionNamespace getVariable ["lc_f4live", false]) then {
    call compile preprocessFileLineNumbers "f4live.sqf";
};

if (missionNamespace getVariable ["lc_f4save", false]) then {
    call compile preprocessFileLineNumbers "f4save.sqf";
};

if (!lc_roundTrip) exitWith {};

lc_customSaved = [1.5, -0.000123, 12345.678, "quote "" and, comma", true, [1, [2, [3]]], createHashMapFromArray [["k", 1], ["n", [true, "x"]]]];
["lc_custom", {lc_customSaved}, {
    params ["_data"];
    lc_customLoaded = _data;
}] call uksf_persistence_fnc_registerSerializer;
