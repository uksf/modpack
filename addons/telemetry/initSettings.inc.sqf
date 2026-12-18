[
    QGVAR(enabled),
    "CHECKBOX",
    ["Capture", "Records operation telemetry on the server, headless clients and players. Off pauses capture in the open recording until an admin turns it on."],
    ["UKSF", QUOTE(COMPONENT_BEAUTIFIED)],
    true,
    1,
    {call FUNC(captureEnable)}
] call CBA_fnc_addSetting;

[
    QGVAR(loadoutKeyframe),
    "SLIDER",
    ["Loadout keyframe interval", "Seconds between full loadout snapshots of each player while the loadouts area is on"],
    ["UKSF", QUOTE(COMPONENT_BEAUTIFIED)],
    [5, 3600, 600, 0],
    1
] call CBA_fnc_addSetting;
