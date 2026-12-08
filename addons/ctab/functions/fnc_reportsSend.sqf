#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Sends the report in the Reports app to the selected recipients as a cTab message.
        The message lists each filled field. Each filled grid field adds a cTab marker at that grid.
        cTab shows these markers to every player on the sender's encryption key, not only to the recipients.
        A grid that does not parse to a point on the map stops the send.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_ctab_fnc_reportsSend
*/
GVAR(reportType) params ["_title", "_fields"];

private _recipients = [APP_CTRL(reportRecipients)] call FUNC(recipientsSelected);
if (_recipients isEqualTo []) exitWith {
    [APP_CTRL(reportStatus), ["Select at least one recipient."]] call FUNC(setInfo);
};

private _lines = [_title];
private _attachments = [];
private _badGrid = "";
{
    _x params ["_label", "_default"];
    private _value = ctrlText ((APP_CTRL(reportRows) select _forEachIndex) select 1);
    if (_value == "") then {continue};

    _lines pushBack format ["%1: %2", _label, _value];
    if (_default == "grid") then {
        private _parsed = [_value] call ctab_messaging_fnc_parseGridPosition;
        _parsed params [["_position", []], ["_precision", []]];
        private _centre = if (count _position == 2 && {count _precision == 2}) then {
            [(_position select 0) + (_precision select 0) / 2, (_position select 1) + (_precision select 1) / 2]
        } else {
            [-1, -1]
        };
        if (_centre findIf {!(_x isEqualType 0) || {_x < 0} || {_x > worldSize}} != -1) then {
            _badGrid = _value;
            break;
        };
        _attachments pushBack [0, _label, AGLToASL (_centre + [0])];
    };
} forEach _fields;

if (_badGrid != "") exitWith {
    [APP_CTRL(reportStatus), [format ["Grid %1 is not on this map.", [_badGrid] call FUNC(escapeText)]]] call FUNC(setInfo);
};

[[_title, _lines joinString endl, 0, _attachments], _recipients] call ctab_messaging_fnc_sendMessage;
APP_CTRL(reportRecipients) lbSetCurSel -1;
private _status = [format ["%1 sent to %2.", _title, count _recipients]];
if (_attachments isNotEqualTo []) then {
    _status pushBack "Grid markers are shown to everyone on your encryption key.";
};
[APP_CTRL(reportStatus), _status] call FUNC(setInfo);
