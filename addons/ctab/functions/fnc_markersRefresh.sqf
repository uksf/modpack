#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Lists the cTab user markers on the player's side in the Markers app, with each marker's text and grid.
        The value of each entry is the cTab marker ID.
        Selects the selected marker again by its ID, without reloading it into the editor.
        After this player saves a marker, the save gives it a new ID, so the newest marker of this player with the saved position and text becomes the selection.
        Runs when the app opens, after a save or delete, and on each cTab userMarkerListUpdated event.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_markersRefresh
*/
if (isNull APP_CTRL(markerList)) exitWith {};

lbClear APP_CTRL(markerList);
private _select = -1;
private _savedId = -1;
private _savedEntry = -1;
{
    _x params ["_id", "_data"];
    _data params ["_position", "_icon", "", "", "_text", ["_creator", objNull]];
    private _name = (MARKER_ICONS select {_x select 1 == _icon}) param [0, ["Marker"]] select 0;
    private _entry = APP_CTRL(markerList) lbAdd format ["%1 - %2 (%3)", _text, _name, [_position] call ctab_core_fnc_gridPosition];
    APP_CTRL(markerList) lbSetValue [_entry, _id];
    if (_id == GVAR(markerSelectedId)) then {
        _select = _entry;
    };
    if (_id > _savedId && {[_position, _text] isEqualTo GVAR(markerSaved)} && {_creator isEqualTo cTab_player}) then {
        _savedId = _id;
        _savedEntry = _entry;
    };
} forEach ([cTab_userMarkerLists, call cTab_fnc_getPlayerEncryptionKey, []] call cTab_fnc_getFromPairs);

if (_savedId >= 0) then {
    GVAR(markerSelectedId) = _savedId;
    GVAR(markerSaved) = [];
    _select = _savedEntry;
};

GVAR(markersRefreshing) = true;
APP_CTRL(markerList) lbSetCurSel _select;
GVAR(markersRefreshing) = false;
