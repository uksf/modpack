[
    QGVAR(enabled),
    "CHECKBOX",
    ["Capture", "Records operation telemetry on the server, headless clients and players. Off pauses capture in the open recording until an admin turns it on."],
    ["UKSF", QUOTE(COMPONENT_BEAUTIFIED)],
    true,
    1,
    {call FUNC(captureEnable)}
] call CBA_fnc_addSetting;
