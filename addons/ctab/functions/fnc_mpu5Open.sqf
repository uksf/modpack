#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Builds the MPU-5 app header, with the page and radio selectors, then the selected page.
        Pages set the talk groups and power, the TX slots and monitor audio, or the radio over IP gateway and bridge, or send video feeds to TOC screens. The Feeds page is listed only when the TOC screen functions are loaded.
        Every 2 seconds the page status updates, and the app is rebuilt when the player picks up, drops, or swaps a radio.

    Parameter(s):
        0: cTab display <DISPLAY>
        1: App content group <CONTROL>

    Return Value:
        Nothing

    Example:
        [_display, _group] call uksf_ctab_fnc_mpu5Open
*/

params ["", "_group"];

GVAR(mpu5Inventory) = [] call acre_api_fnc_getCurrentRadioList;
GVAR(mpu5Error) = "";
[{
    params ["_group", "_handle"];
    if (isNull _group) exitWith {
        [_handle] call CBA_fnc_removePerFrameHandler;
    };
    call FUNC(mpu5Refresh);
}, 2, _group] call CBA_fnc_addPerFrameHandler;

private _radios = ([] call acre_api_fnc_getCurrentRadioList) select {([_x] call acre_api_fnc_getBaseRadio) == MPU5_CLASS};
if (_radios isEqualTo []) exitWith {
    [_group, "cTab_RscText", [0.03, 0.02, 0.4, 0.08], "MPU-5"] call FUNC(createCtrl);
    private _info = [_group, [0.03, 0.12, 0.94, 0.3]] call FUNC(createInfo);
    [_info, ["No MPU-5 carried."]] call FUNC(setInfo);
};
if !(GVAR(mpu5Radio) in _radios) then {
    GVAR(mpu5Radio) = _radios select 0;
};

private _pages = [["Talk groups", "talkgroups"], ["TX slots and audio", "slots"], ["Gateway and bridge", "gateway"]];
if (!isNil "Iceman_fnc_toc_startStream") then {
    _pages pushBack ["Feeds", "feeds"];
};
if (_pages findIf {_x select 1 == GVAR(mpu5Page)} == -1) then {
    GVAR(mpu5Page) = "talkgroups";
};
[_group, [0.03, 0.02, 0.4, 0.08], _pages, GVAR(mpu5Page), {
    params ["_page", "_combo"];
    GVAR(mpu5Page) = _page;
    call FUNC(mpu5Reopen);
}] call FUNC(createCombo);

[_group, [0.45, 0.02, 0.52, 0.08], _radios apply {[format ["MPU-5 %1", (_radios find _x) + 1], _x]}, GVAR(mpu5Radio), {
    params ["_radioId"];
    if (call FUNC(mpu5Changed)) exitWith {};
    GVAR(mpu5Radio) = _radioId;
    call FUNC(mpu5Refresh);
}] call FUNC(createCombo);

switch (GVAR(mpu5Page)) do {
    case "slots": {[_group] call FUNC(mpu5PageSlots)};
    case "gateway": {[_group] call FUNC(mpu5PageGateway)};
    case "feeds": {[_group] call FUNC(mpu5PageFeeds)};
    default {[_group] call FUNC(mpu5PageTalkgroups)};
};

call FUNC(mpu5Refresh);
