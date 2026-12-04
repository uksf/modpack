#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Shows every local thermal beacon object for the first interval of each flash period and deletes objects whose unit died or was deleted. The server switches the beacon state off
        While lit, each beacon is scaled so it covers at least THERMAL_BEACON_MIN_PIXELS on screen at the current camera distance and zoom, so it stays visible at range

    Parameters:
        0: Arguments <ARRAY>
        1: Handler ID <NUMBER>

    Return value:
        Nothing

    Example:
        [[], _id] call uksf_equipment_fnc_thermalBeaconFlash
*/
params ["", "_id"];

private _lit = CBA_missionTime % THERMAL_BEACON_FLASH_PERIOD < THERMAL_BEACON_FLASH_INTERVAL;
private _litChanged = _lit isNotEqualTo GVAR(thermalBeaconLit);
GVAR(thermalBeaconLit) = _lit;

private _cameraPosition = positionCameraToWorld [0, 0, 0];
private _cameraRight = (positionCameraToWorld [1, 0, 0]) vectorDiff _cameraPosition;
private _pixelsPerScreenUnit = (getResolution select 0) / safeZoneW;

GVAR(thermalBeacons) = GVAR(thermalBeacons) select {
    _x params ["_unit", "_beacon"];
    if (!alive _unit || {isNull _beacon}) then {
        deleteVehicle _beacon;
        false
    } else {
        if (_litChanged) then { _beacon hideObject !_lit };
        if (_lit) then {
            private _position = ASLToAGL getPosASLVisual _beacon;
            private _screenCentre = worldToScreen _position;
            private _screenRight = worldToScreen (_position vectorAdd _cameraRight);
            if (_screenCentre isNotEqualTo [] && {_screenRight isNotEqualTo []}) then {
                private _pixelsPerMetre = (abs ((_screenRight select 0) - (_screenCentre select 0))) * _pixelsPerScreenUnit;
                private _diameter = THERMAL_BEACON_MIN_PIXELS / (_pixelsPerMetre max 0.001);
                _beacon setObjectScale (((_diameter / THERMAL_BEACON_SPHERE_DIAMETER) max THERMAL_BEACON_SCALE) min THERMAL_BEACON_MAX_SCALE);
            };
        };
        true
    };
};

if (GVAR(thermalBeacons) isEqualTo []) then {
    [_id] call CBA_fnc_removePerFrameHandler;
    GVAR(thermalBeaconPFH) = -1;
};
