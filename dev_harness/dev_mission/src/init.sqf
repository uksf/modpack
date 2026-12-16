odt_seedBoxes = 2500;
diag_log text format ["[ODT] init %1 server=%2 interface=%3", diag_tickTime toFixed 3, isServer, hasInterface];
if (isServer) then {
    private _code = compile preprocessFileLineNumbers "odtServer.sqf";
    diag_log text format ["[ODT] serverCompiled %1", count str _code];
    [] spawn _code;
};
if (hasInterface) then {
    private _code = compile preprocessFileLineNumbers "odtPlayer.sqf";
    diag_log text format ["[ODT] playerCompiled %1", count str _code];
    [] spawn _code;
};
if (!isServer && {!hasInterface}) then {
    [] spawn {
        while {true} do {
            diag_log text format ["[ODT] hcLocal %1 %2", diag_tickTime toFixed 3, {local _x} count allUnits];
            sleep 30;
        };
    };
};
