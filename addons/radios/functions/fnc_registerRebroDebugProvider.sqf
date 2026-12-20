#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Registers the rebro connections radio debug provider with Zeus.

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_radios_fnc_registerRebroDebugProvider
*/

#define SIGNAL_COLOUR(POWER) (if (POWER < 0) then {[0, 0, 0, 1]} else {[linearConversion [0.5, 1, POWER, 1, 0, true], linearConversion [0, 0.5, POWER, 0, 1, true], 0, 1]})

private _fnc_serverGetter = {
    private _rebroNetIds = GVAR(rebroStations) select {alive _x} apply {netId _x};
    private _sourceData = EGVAR(zeus,debugClientData) getOrDefault [QGVAR(signalData), createHashMap];

    private _keyToNetId = createHashMap;
    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 1}) then { continue };
        private _player = _entry select 0;
        if (isNull _player) then { continue };
        _keyToNetId set [_x, netId _player];
    } forEach keys _sourceData;

    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 2}) then { continue };
        private _connectionData = _entry select 1;
        {
            if !(_x in _keyToNetId) then {
                private _object = objectFromNetId _x;
                if (!isNull _object) then {
                    _keyToNetId set [_x, _x];
                };
            };
        } forEach keys _connectionData;
    } forEach keys _sourceData;

    private _connections = [];
    {
        private _entry = _sourceData get _x;
        if (!(_entry isEqualType []) || {count _entry < 2}) then { continue };
        private _receiver = _entry select 0;
        private _connectionData = _entry select 1;
        if (isNull _receiver) then { continue };

        {
            private _value = _connectionData get _x;
            if (!(_value isEqualType []) || {count _value < 2}) then { continue };
            _value params ["_displayPower", ["_rebroNetId", ""], ["_rebroReceivePower", 0], ["_rebroTransmitPower", 0]];
            if (_rebroNetId != "") then {
                private _transmitterNetId = _keyToNetId getOrDefault [_x, ""];
                if (_transmitterNetId != "") then {
                    _connections pushBack [
                        _transmitterNetId,
                        _rebroNetId,
                        netId _receiver,
                        _displayPower,
                        _rebroReceivePower,
                        _rebroTransmitPower
                    ];
                };
            };
        } forEach keys _connectionData;
    } forEach keys _sourceData;

    [_rebroNetIds, _connections]
};

private _fnc_draw3d = {
    params ["_data", "_cameraPosition", "_maxDistance"];
    _data params ["_rebroNetIds", "_connections"];

    private _rebroIcon = "\a3\ui_f\data\map\markers\military\triangle_ca.paa";
    private _rebroColour = [0, 1, 1, 1];

    {
        private _rebroStation = objectFromNetId _x;
        if (isNull _rebroStation) then { continue };

        private _position = ASLToAGL getPosASLVisual _rebroStation;
        if (_cameraPosition distance _position > _maxDistance) then { continue };

        drawIcon3D [_rebroIcon, _rebroColour, _position, 1, 1, 0, "ReBro", 1, 0.025, "TahomaB", "center", true];
    } forEach _rebroNetIds;

    {
        _x params ["_transmitterNetId", "_rebroNetId", "_receiverNetId", "_displayPower", "_rebroReceivePower", "_rebroTransmitPower"];

        private _transmitter = objectFromNetId _transmitterNetId;
        private _rebroStation = objectFromNetId _rebroNetId;
        private _receiver = objectFromNetId _receiverNetId;
        if (isNull _transmitter || {isNull _rebroStation} || {isNull _receiver}) then { continue };

        private _transmitterPosition = ASLToAGL getPosASLVisual _transmitter;
        private _rebroPosition = ASLToAGL getPosASLVisual _rebroStation;
        private _receiverPosition = ASLToAGL getPosASLVisual _receiver;

        if (_cameraPosition distance _rebroPosition > _maxDistance
            && {_cameraPosition distance _transmitterPosition > _maxDistance}
            && {_cameraPosition distance _receiverPosition > _maxDistance}) then { continue };

        if (_displayPower < 0) then {
            private _deadColour = [0, 0, 0, 1];
            drawLine3D [_transmitterPosition, _rebroPosition, _deadColour];
            drawLine3D [_rebroPosition, _receiverPosition, _deadColour];
        } else {
            drawLine3D [_transmitterPosition, _rebroPosition, SIGNAL_COLOUR(_rebroReceivePower)];
            drawLine3D [_rebroPosition, _receiverPosition, SIGNAL_COLOUR(_rebroTransmitPower)];
        };
    } forEach _connections;
};

private _fnc_drawMap = {
    params ["_data", "_map"];
    _data params ["_rebroNetIds", "_connections"];

    private _rebroIcon = "\a3\ui_f\data\map\markers\military\triangle_ca.paa";
    private _rebroColour = [0, 1, 1, 1];

    {
        private _rebroStation = objectFromNetId _x;
        if (isNull _rebroStation) then { continue };

        _map drawIcon [_rebroIcon, _rebroColour, _rebroStation, 24, 24, 0, "ReBro", 1, 0.04, "TahomaB", "right"];
    } forEach _rebroNetIds;

    private _arrowIcon = "\a3\ui_f\data\map\markers\military\triangle_ca.paa";

    {
        _x params ["_transmitterNetId", "_rebroNetId", "_receiverNetId", "_displayPower", "_rebroReceivePower", "_rebroTransmitPower"];

        private _transmitter = objectFromNetId _transmitterNetId;
        private _rebroStation = objectFromNetId _rebroNetId;
        private _receiver = objectFromNetId _receiverNetId;
        if (isNull _transmitter || {isNull _rebroStation} || {isNull _receiver}) then { continue };

        private _transmitterPosition = getPos _transmitter;
        private _rebroPosition = getPos _rebroStation;
        private _receiverPosition = getPos _receiver;
        private _mid1 = [(_transmitterPosition#0 + _rebroPosition#0) / 2, (_transmitterPosition#1 + _rebroPosition#1) / 2];
        private _mid2 = [(_rebroPosition#0 + _receiverPosition#0) / 2, (_rebroPosition#1 + _receiverPosition#1) / 2];
        private _dir1 = _transmitterPosition getDir _rebroPosition;
        private _dir2 = _rebroPosition getDir _receiverPosition;

        if (_displayPower < 0) then {
            private _deadColour = [0, 0, 0, 1];
            _map drawLine [_transmitter, _rebroStation, _deadColour];
            _map drawLine [_rebroStation, _receiver, _deadColour];
            _map drawIcon [_arrowIcon, _deadColour, _mid1, 16, 16, _dir1, "", 0];
            _map drawIcon [_arrowIcon, _deadColour, _mid2, 16, 16, _dir2, "", 0];
        } else {
            private _colour1 = SIGNAL_COLOUR(_rebroReceivePower);
            private _colour2 = SIGNAL_COLOUR(_rebroTransmitPower);
            _map drawLine [_transmitter, _rebroStation, _colour1];
            _map drawLine [_rebroStation, _receiver, _colour2];
            _map drawIcon [_arrowIcon, _colour1, _mid1, 16, 16, _dir1, "", 0];
            _map drawIcon [_arrowIcon, _colour2, _mid2, 16, 16, _dir2, "", 0];
        };
    } forEach _connections;
};

[QEGVAR(zeus,registerDebugProvider), [QGVAR(rebroConnections), createHashMapFromArray [
    ["draw3d", _fnc_draw3d],
    ["drawMap", _fnc_drawMap],
    ["serverGetter", _fnc_serverGetter],
    ["getterInterval", 1],
    ["clientDataKey", QGVAR(signalData)],
    ["menuName", "Rebro Connections"],
    ["menuPriority", -70],
    ["menuCondition", {true}]
]]] call CBA_fnc_localEvent;
