#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Registers the direct radio network debug provider with Zeus.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_radios_fnc_registerNetworkDebugProvider
*/

#define SIGNAL_COLOUR(POWER) (if (POWER < 0) then {[0, 0, 0, 1]} else {[linearConversion [0.5, 1, POWER, 1, 0, true], linearConversion [0, 0.5, POWER, 0, 1, true], 0, 1]})

private _fnc_serverGetter = {
    private _netIds = [];
    private _keyToIndex = createHashMap;
    private _sourceData = EGVAR(zeus,debugClientData) getOrDefault [QGVAR(signalData), createHashMap];

    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 1}) then { continue };
        private _player = _entry select 0;
        if (isNull _player) then { continue };
        _keyToIndex set [_x, count _netIds];
        _netIds pushBack (netId _player);
    } forEach keys _sourceData;

    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 2}) then { continue };
        private _connectionData = _entry select 1;
        {
            if !(_x in _keyToIndex) then {
                private _object = objectFromNetId _x;
                if (!isNull _object) then {
                    _keyToIndex set [_x, count _netIds];
                    _netIds pushBack _x;
                };
            };
        } forEach keys _connectionData;
    } forEach keys _sourceData;

    private _links = [];
    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 2}) then { continue };
        private _connectionData = _entry select 1;
        private _receiverIndex = _keyToIndex getOrDefault [_x, -1];
        if (_receiverIndex < 0) then { continue };

        {
            private _value = _connectionData get _x;
            if (!(_value isEqualType []) || {count _value < 1}) then { continue };
            _value params ["_displayPower", ["_rebroNetId", ""]];
            if (_rebroNetId == "") then {
                private _transmitterIndex = _keyToIndex getOrDefault [_x, -1];
                if (_transmitterIndex >= 0) then {
                    _links pushBack [_transmitterIndex, _receiverIndex, _displayPower];
                };
            };
        } forEach keys _connectionData;
    } forEach keys _sourceData;

    [_netIds, _links]
};

private _fnc_draw3d = {
    params ["_data", "_cameraPosition", "_maxDistance"];
    _data params ["_netIds", "_links"];

    {
        _x params ["_fromIndex", "_toIndex", "_power"];

        private _from = objectFromNetId (_netIds select _fromIndex);
        private _to = objectFromNetId (_netIds select _toIndex);
        if (isNull _from || {isNull _to}) then { continue };

        private _fromPosition = ASLToAGL getPosASLVisual _from;
        private _toPosition = ASLToAGL getPosASLVisual _to;
        if (_cameraPosition distance _fromPosition > _maxDistance && {_cameraPosition distance _toPosition > _maxDistance}) then { continue };

        drawLine3D [_fromPosition, _toPosition, SIGNAL_COLOUR(_power)];
    } forEach _links;
};

private _fnc_drawMap = {
    params ["_data", "_map"];
    _data params ["_netIds", "_links"];

    private _arrowIcon = "\a3\ui_f\data\map\markers\military\triangle_ca.paa";

    {
        _x params ["_fromIndex", "_toIndex", "_power"];

        private _from = objectFromNetId (_netIds select _fromIndex);
        private _to = objectFromNetId (_netIds select _toIndex);
        if (isNull _from || {isNull _to}) then { continue };

        private _lineColour = SIGNAL_COLOUR(_power);
        _map drawLine [_from, _to, _lineColour];

        private _fromPosition = getPos _from;
        private _toPosition = getPos _to;
        private _midPosition = [(_fromPosition#0 + _toPosition#0) / 2, (_fromPosition#1 + _toPosition#1) / 2];
        private _direction = _fromPosition getDir _toPosition;
        _map drawIcon [_arrowIcon, _lineColour, _midPosition, 16, 16, _direction, "", 0];
    } forEach _links;
};

[QEGVAR(zeus,registerDebugProvider), [QGVAR(network), createHashMapFromArray [
    ["draw3d", _fnc_draw3d],
    ["drawMap", _fnc_drawMap],
    ["serverGetter", _fnc_serverGetter],
    ["getterInterval", 1],
    ["clientDataKey", QGVAR(signalData)],
    ["menuName", "Radio Network"],
    ["menuPriority", -80],
    ["menuCondition", {true}]
]]] call CBA_fnc_localEvent;
