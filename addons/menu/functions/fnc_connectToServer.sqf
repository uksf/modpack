#include "script_component.hpp"
/*
    Author:
        Tim Beswick, Gruppe Adler https://github.com/gruppe-adler/gruppe_adler_mod/tree/master/addons/ui

    Description:
        Connects to the selected UKSF server.
        Uses the password CBA cached for the server, so a cached password connects with no prompt.
        A password cached for the same port on the previous server IP is copied to the current IP first,
        so players keep their saved passwords after a server move.
        With no cached password, the game shows its password screen, and CBA caches what the player enters.
        A second click for the same server on the same main menu means the cached password failed,
        so that click sends no password and the game shows its password screen, prefilled by CBA.

    Parameter(s):
        None

    Return Value:
        Nothing

    Example:
        call uksf_menu_fnc_connectToServer
*/

#define SERVER_IP "137.74.205.118"
#define PREVIOUS_SERVER_IP "54.36.165.77"

private _port = uiNamespace getVariable [QGVAR(selectedPort), "2302"];
private _server = format ["%1:%2", SERVER_IP, _port];

private _passwordCache = profileNamespace getVariable ["cba_ui_ServerPasswords", [[], []]];
_passwordCache params ["_cachedServers", "_cachedPasswords"];
private _previousIndex = _cachedServers find format ["%1:%2", PREVIOUS_SERVER_IP, _port];
if (!(_server in _cachedServers) && {_previousIndex != -1}) then {
    _cachedPasswords set [_cachedServers pushBack _server, _cachedPasswords param [_previousIndex, ""]];
    profileNamespace setVariable ["cba_ui_ServerPasswords", _passwordCache];
    saveProfileNamespace;
};

private _password = "";
if (uiNamespace getVariable [QGVAR(cachedPasswordServer), ""] == _server) then {
    uiNamespace setVariable [QGVAR(cachedPasswordServer), nil];
} else {
    _password = _cachedPasswords param [_cachedServers find _server, ""];
    if (_password != "") then {
        uiNamespace setVariable [QGVAR(cachedPasswordServer), _server];
    };
};

connectToServer [SERVER_IP, parseNumber _port, _password];
