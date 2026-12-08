#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Updates the controls of the shown MPU-5 app page and the status of the selected radio.
        Shows the volume entry nearest to the talk group's volume, and changing only the ear keeps the real volume.
        Rebuilds the talk group page when the selected radio gained or lost a bridge, so the Bridge entry matches the radio.
        Rebuilds the app when the carried radios changed.
        The gateway line says whether ACRE has the link working. The bridge line shows the channel that was copied, which does not follow later changes on the ordinary radio.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_mpu5Refresh
*/

if (call FUNC(mpu5Changed)) exitWith {};
if (isNull APP_CTRL(mpu5Info)) exitWith {};
if (GVAR(mpu5Page) == "talkgroups" && {
    (([GVAR(mpu5Radio)] call acre_sys_mpu5_fnc_getBridge) != "") isNotEqualTo ((MPU5_TALKGROUPS + 1) in (APP_CTRL(mpu5Talkgroup) getVariable [QGVAR(values), []]))
}) exitWith {
    call FUNC(mpu5Reopen);
};

private _radioId = GVAR(mpu5Radio);
private _talkgroup = [_radioId] call acre_api_fnc_getRadioChannel;
private _monitors = [_radioId] call acre_sys_mpu5_fnc_getMonitors;
private _on = ([_radioId, "getOnOffState"] call acre_sys_data_fnc_dataEvent) == 1;
private _selectValue = {
    params ["_combo", "_value"];
    private _index = 0 max ((_combo getVariable [QGVAR(values), []]) find _value);
    if (isNull _combo || {lbCurSel _combo == _index}) exitWith {};
    _combo lbSetCurSel _index;
};
private _lines = [];
GVAR(mpu5Refreshing) = true;

switch (GVAR(mpu5Page)) do {
    case "slots": {
        private _slots = [_radioId] call acre_sys_mpu5_fnc_getTxSlots;
        {
            [_x, _slots select (_x getVariable QGVAR(slot))] call _selectValue;
        } forEach (uiNamespace getVariable [QGVAR(mpu5Slots), []]);
        ([_radioId, GVAR(mpu5AudioTalkgroup)] call acre_sys_mpu5_fnc_getMonitorAudio) params ["_volume", "_ear"];
        private _volumes = APP_CTRL(mpu5Volume) getVariable [QGVAR(values), []];
        private _nearest = _volumes apply {[abs (_x - _volume), _x]};
        _nearest sort true;
        [APP_CTRL(mpu5Volume), (_nearest param [0, [0, 1]]) select 1] call _selectValue;
        [APP_CTRL(mpu5Ear), _ear] call _selectValue;

        _lines pushBack "Hold the CBA key ACRE2 > MPU-5 TX slot N to transmit on that slot's talk group.";
        _lines pushBack "Talk groups in a TX slot are also heard.";
        _lines pushBack format ["TG %1 audio applies while it is monitored and is not the active talk group.", GVAR(mpu5AudioTalkgroup)];
        private _monitorAudio = [];
        {
            ([_radioId, _x] call acre_sys_mpu5_fnc_getMonitorAudio) params ["_volume", "_ear"];
            _monitorAudio pushBack format ["TG %1 %2%3 %4", _x, round (_volume * 100), "%", ["radio ear", "left", "both", "right"] select ((_ear + 2) min 3 max 0)];
        } forEach _monitors;
        _lines pushBack format ["Monitored: %1", ["none", _monitorAudio joinString ", "] select (_monitorAudio isNotEqualTo [])];
    };
    case "gateway": {
        ([_radioId] call acre_sys_mpu5_fnc_getGateway) params [["_gatewayRadio", ""], ["_gatewayTalkgroup", 0]];
        private _bridgeRadio = [_radioId] call acre_sys_mpu5_fnc_getBridge;
        [APP_CTRL(mpu5GatewayRadio), _gatewayRadio] call _selectValue;
        if (_gatewayRadio != "") then {
            [APP_CTRL(mpu5GatewayTalkgroup), _gatewayTalkgroup] call _selectValue;
        };
        [APP_CTRL(mpu5BridgeRadio), _bridgeRadio] call _selectValue;

        private _radioName = {
            params ["_id"];
            getText (configFile >> "CfgWeapons" >> ([_id] call acre_api_fnc_getBaseRadio) >> "displayName")
        };
        _lines pushBack (switch (true) do {
            case (_gatewayRadio == ""): {"Gateway: off"};
            case (acre_sys_mpu5_gateways findIf {_x select 0 == _radioId} >= 0): {
                format ["Gateway: %1 channel %2 linked to TG %3 both ways", [_gatewayRadio] call _radioName, [_gatewayRadio] call acre_api_fnc_getRadioChannel, _gatewayTalkgroup]
            };
            default {
                format ["Gateway: set to %1 and TG %2, but not working. Both radios must be on and carried by you, and the %1 must be in a single-channel mode.", [_gatewayRadio] call _radioName, _gatewayTalkgroup]
            };
        });
        _lines pushBack (if (_bridgeRadio == "") then {"Bridge: off"} else {
            private _bridge = [_radioId, "getState", "mpu5Bridge"] call acre_sys_data_fnc_dataEvent;
            private _pairs = if (isNil "_bridge") then {[]} else {_bridge param [1, []]};
            private _index = _pairs findIf {_x select 0 == "frequencyTX"};
            private _frequency = if (_index < 0) then {"?"} else {(_pairs select _index) select 1};
            format ["Bridge: BRIDGE channel is a copy of the %1 channel at %2 MHz. Changes on the %1 are not copied; select the bridge again to copy them.", [_bridgeRadio] call _radioName, _frequency]
        });
        _lines pushBack format ["Current channel: %1", [_radioId] call acre_sys_mpu5_fnc_getChannelDescription];
        if (GVAR(mpu5Error) != "") then {
            _lines pushBack GVAR(mpu5Error);
        };
    };
    case "feeds": {
        if (isNil "Iceman_fnc_toc_startStream") exitWith {_lines pushBack "TOC screens are not loaded."};
        _lines pushBack format ["%1 feeds from cTab helmet cameras and UAVs.", count GVAR(mpu5Feeds)];
        if (GVAR(mpu5FeedStatus) != "") then {
            _lines pushBack GVAR(mpu5FeedStatus);
        };
    };
    default {
        [APP_CTRL(mpu5Talkgroup), _talkgroup] call _selectValue;
        {
            private _monitored = (_x getVariable QGVAR(talkgroup)) in _monitors;
            _x ctrlSetText format [["%1", "[%1]"] select _monitored, _x getVariable QGVAR(talkgroup)];
        } forEach (uiNamespace getVariable [QGVAR(mpu5Monitors), []]);

        _lines pushBack format ["Talk group: %1", [_talkgroup, "BRIDGE"] select (_talkgroup > MPU5_TALKGROUPS)];
        _lines pushBack format ["Monitoring: %1", ["none", _monitors joinString ", "] select (_monitors isNotEqualTo [])];
        _lines pushBack "Emergency TG 16 is always heard.";
    };
};

GVAR(mpu5Refreshing) = false;

APP_CTRL(mpu5Power) ctrlSetText (["Power: off", "Power: on"] select _on);
if (_on) then {
    ([_radioId] call acre_sys_mpu5_fnc_getMeshStatus) params ["_links", "_reachable"];
    _lines pushBack format ["Mesh: %1 direct links, %2 reachable nodes", _links, _reachable];
} else {
    _lines pushBack "Mesh: radio off";
};

[APP_CTRL(mpu5Info), _lines] call FUNC(setInfo);
