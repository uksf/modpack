// Conspicuity
[
    QGVAR(conspicuity),
    "CHECKBOX",
    ["Conspicuity", "Determines if this op should use player conspicuity checks"],
    [COMPONENT_NAME, "Conspicuity"],
    false,
    1,
    {
        params ["_value"];
        [_value] call FUNC(setConspicuityEnabled);
    }
] call CBA_settings_fnc_init;

[
    QGVAR(conspicuityGearWhitelistString),
    "EDITBOX",
    ["Conspicuity gear whitelist", "Allows items to be ignored in conspicuity checks. Supports weapons, backpacks, and uniforms only"],
    [COMPONENT_NAME, "Conspicuity"],
    "[]",
    1,
    {
        GVAR(conspicuityGearWhitelist) = call compile _this;
        GVAR(conspicuityGearWhitelist) append CONSPICUITY_DEFAULT_WHITELIST;
    }
] call CBA_settings_fnc_init;

// Basic support
[
    QGVAR(support),
    "CHECKBOX",
    ["Support", "Determines if basic AI support functionality is used"],
    [COMPONENT_NAME, "Support"],
    true,
    1
] call CBA_settings_fnc_init;

[
    QGVAR(supportChance),
    "SLIDER",
    ["Support Chance", "Chance for support to be called in by AI"],
    [COMPONENT_NAME, "Support"],
    [0, 50, 25, 0],
    1
] call CBA_settings_fnc_init;

[
    QGVAR(supportDistance),
    "SLIDER",
    ["Support Distance", "Defines distance (m) that AI groups will support each other. Emulates short-range radio communications. Larger values could adversely affect performance"],
    [COMPONENT_NAME, "Support"],
    [250, 1500, 500, 0],
    1
] call CBA_settings_fnc_init;

// Artillery Support
[
    QGVAR(artillerySupport),
    "CHECKBOX",
    ["Artillery Support", "Determines if AI should be able to call in artillery support"],
    [COMPONENT_NAME, "Artillery Support"],
    true,
    1
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportChance),
    "SLIDER",
    ["Artillery Support Chance", "Chance for artillery to be called in by AI"],
    [COMPONENT_NAME, "Artillery Support"],
    [0, 50, 5, 0],
    1
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportBaseDistance),
    "SLIDER",
    ["Artillery Base Distance", "Distance (m) to determine if artillery is in radio range. Defined as radius around unit"],
    [COMPONENT_NAME, "Artillery Support"],
    [500, 2000, 500, 0],
    1
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportRtoDistance),
    "SLIDER",
    ["Artillery RTO Distance", "Distance (m) to determine if artillery is in radio range of an RTO. Defined as radius around unit"],
    [COMPONENT_NAME, "Artillery Support"],
    [500, 5000, 1000, 0],
    1
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportMastDistance),
    "SLIDER",
    ["Artillery Mast Distance", "Distance (m) to determine if artillery is in radio range of a mast. Defined as radius around object"],
    [COMPONENT_NAME, "Artillery Support"],
    [500, 10000, 2000, 0],
    1
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportRtoBackpacksString),
    "EDITBOX",
    ["RTO Backpacks", "Class names for backpacks that determine if a unit is an RTO"],
    [COMPONENT_NAME, "Artillery Support"],
    "['UK3CB_BAF_B_Bergen_OLI_JTAC_A']",
    1,
    {GVAR(artillerySupportRtoBackpacks) = call compile _this;}
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportFoBackpacksString),
    "EDITBOX",
    ["FO Backpacks", "Class names for backpacks that determine if a unit is a FO"],
    [COMPONENT_NAME, "Artillery Support"],
    "['UK3CB_BAF_B_Bergen_OLI_JTAC_H_A']",
    1,
    {GVAR(artillerySupportFoBackpacks) = call compile _this;}
] call CBA_settings_fnc_init;

[
    QGVAR(artillerySupportMastObjectsString),
    "EDITBOX",
    ["Mast Objects", "Class names for mast objects"],
    [COMPONENT_NAME, "Artillery Support"],
    "['Land_antenna','Land_Communication_F','acre_oe_303']",
    1,
    {GVAR(artillerySupportMastObjects) = call compile _this;}
] call CBA_settings_fnc_init;
