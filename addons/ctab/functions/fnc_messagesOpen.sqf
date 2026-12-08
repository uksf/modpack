#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Builds the Messages app, a chat screen over cTab's own messages.
        The history shows the newest messages, sent and received, in a box that scrolls. Sending uses cTab's message system, so the messages also appear in the cTab message screen.
        The recipient list is rebuilt on each cTab list update, so players who join or pick up a device appear without reopening the app.

    Parameter(s):
        0: cTab display <DISPLAY>
        1: App content group <CONTROL>

    Return Value:
        Nothing

    Example:
        [_display, _group] call uksf_ctab_fnc_messagesOpen
*/
params ["", "_group"];

[_group, "cTab_RscText", [0.02, 0.03, 0.58, 0.08], "Messages"] call FUNC(createCtrl);
private _scroll = [_group, "RscControlsGroup", [0.02, 0.12, 0.58, 0.72]] call FUNC(createCtrl);
(ctrlPosition _scroll) params ["", "", "_width", "_height"];
private _history = (ctrlParent _group) ctrlCreate ["RscStructuredText", -1, _scroll];
_history ctrlSetPosition [0, 0, _width * 0.94, _height];
_history ctrlSetFontHeight ((ctrlPosition _group select 3) / 14);
_history ctrlCommit 0;
uiNamespace setVariable [QGVAR(messagesScroll), _scroll];
uiNamespace setVariable [QGVAR(messagesHistory), _history];
uiNamespace setVariable [QGVAR(messagesText), [_group, "cTab_RscEdit", [0.02, 0.86, 0.44, 0.1]] call FUNC(createCtrl)];
[_group, [0.48, 0.86, 0.12, 0.1], "Send", {call FUNC(messagesSend)}] call FUNC(createButton);

[_group, "cTab_RscText", [0.63, 0.03, 0.35, 0.08], "Send to"] call FUNC(createCtrl);
private _recipients = [_group, QGVAR(listBoxMulti), [0.63, 0.12, 0.35, 0.84]] call FUNC(createCtrl);
uiNamespace setVariable [QGVAR(messagesRecipients), _recipients];
[_recipients] call FUNC(recipientsFill);

call FUNC(messagesRefresh);
