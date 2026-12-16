odt_seedBoxes = 2500;
if (isServer) then {
    private _code = compile preprocessFileLineNumbers "odtServer.sqf";
    [] spawn _code;
};
if (hasInterface) then {
    private _code = compile preprocessFileLineNumbers "odtPlayer.sqf";
    [] spawn _code;
};
