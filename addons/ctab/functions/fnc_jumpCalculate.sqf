#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Calculates the jump plan for the drop zone and updates the planner panel.
        The rates are measured in Arma for the steerable parachute: free fall reaches about 67 m/s, the canopy sinks at 3 m/s and flies at 4.4 m/s.
        The canopy drifts with the full wind. Free fall drifts with about a tenth of the wind.
        HALO: the jumper opens 500 m above the drop zone, upwind of it by the canopy drift, so an unsteered canopy lands on it.
        HAHO: the jumper opens 300 m below the exit and flies the canopy on the chosen track, keeping a fifth of the glide range spare.
        An exit too low for the plan over this drop zone is raised, and the panel says so. A HAHO headwind stronger than the planned canopy airspeed gets a warning.
        A drop zone on water uses the sea surface, not the seabed.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_jumpCalculate
*/
GVAR(jumpPlan) = [];

if (GVAR(jumpZone) isEqualTo []) exitWith {
    [APP_CTRL(jumpInfo), ["Click the map to set the drop zone."]] call FUNC(setInfo);
};

private _ground = 0 max getTerrainHeightASL GVAR(jumpZone);
private _haho = GVAR(jumpMode) == "HAHO";
private _lowestRelease = _ground + JUMP_HALO_OPENING + ([100, JUMP_HAHO_FALL] select _haho);
private _release = GVAR(jumpRelease) max _lowestRelease;
private _opening = [_ground + JUMP_HALO_OPENING, _release - JUMP_HAHO_FALL] select _haho;
private _windVector = [wind select 0, wind select 1, 0];
private _windSpeed = vectorMagnitude _windVector;

private _fallHeight = _release - _opening;
private _fallTime = JUMP_FALL_START_TIME + (0 max (_fallHeight - JUMP_FALL_START_HEIGHT)) / JUMP_FALL_SPEED;
private _canopyTime = (_opening - _ground) / JUMP_CANOPY_SINK;
private _glide = _canopyTime * JUMP_CANOPY_SPEED;
private _zone = [GVAR(jumpZone) select 0, GVAR(jumpZone) select 1, 0];

private _track = if (GVAR(jumpHeading) < 0) then {
    [_windVector, [0, 1, 0]] select (_windSpeed < 0.5)
} else {
    [sin GVAR(jumpHeading), cos GVAR(jumpHeading), 0]
};
_track = vectorNormalized _track;

private _openPoint = if (!_haho) then {
    _zone vectorDiff (_windVector vectorMultiply _canopyTime)
} else {
    _zone vectorDiff (_windVector vectorMultiply _canopyTime) vectorDiff (_track vectorMultiply (_glide * JUMP_GLIDE_USED))
};
private _releasePoint = _openPoint vectorDiff (_windVector vectorMultiply (_fallTime * JUMP_FALL_WIND_SHARE));

GVAR(jumpPlan) = [_releasePoint, _openPoint, _glide];

private _lines = [
    format ["Drop zone: %1", [_zone] call ctab_core_fnc_gridPosition],
    format ["Release: %1, %2 m ASL", [_releasePoint] call ctab_core_fnc_gridPosition, round _release],
    format ["Open: %1 m ASL, %2 m above the drop zone", round _opening, round (_opening - _ground)],
    format ["Free fall: %1, canopy: %2", _fallTime call FUNC(formatDuration), _canopyTime call FUNC(formatDuration)],
    format ["Canopy glide in still air: %1", _glide call FUNC(formatDistance)],
    call FUNC(formatWind)
];
if (_release > GVAR(jumpRelease)) then {
    _lines pushBack format ["<t color='#ff8000'>Exit raised to %1 m ASL: the selected exit is too low over this drop zone</t>", round _release];
};
if (_haho && {-(_windVector vectorDotProduct _track) > JUMP_CANOPY_SPEED * JUMP_GLIDE_USED}) then {
    _lines pushBack "<t color='#ff8000'>Headwind on this track is stronger than the planned canopy speed: the canopy will not reach the drop zone</t>";
};
if (_release >= JUMP_OXYGEN_ALTITUDE) then {
    _lines pushBack format ["<t color='#ff8000'>Oxygen required from %1 m ASL</t>", JUMP_OXYGEN_ALTITUDE];
};
[APP_CTRL(jumpInfo), _lines] call FUNC(setInfo);
