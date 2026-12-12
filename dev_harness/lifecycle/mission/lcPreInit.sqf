call compile preprocessFileLineNumbers "settings.sqf";

if (missionNamespace getVariable ["lc_captureSpec", false]) then {
    createMarker ["cap_spec_existing", [14600, 16700]];
    "cap_spec_existing" setMarkerType "mil_dot";
    "cap_spec_existing" setMarkerText "existing";
};

if (missionNamespace getVariable ["lc_l5", ""] isNotEqualTo "") then {
    [] execVM "l5.sqf";
};
if (missionNamespace getVariable ["lc_sealProbe", false]) then {
    [] execVM "open.sqf";
};

if (!lc_roundTrip) exitWith {};

lc_customSaved = [1.5, -0.000123, 12345.678, "quote "" and, comma", true, [1, [2, [3]]], createHashMapFromArray [["k", 1], ["n", [true, "x"]]]];
["lc_custom", {lc_customSaved}, {
    params ["_data"];
    lc_customLoaded = _data;
}] call uksf_persistence_fnc_registerSerializer;
