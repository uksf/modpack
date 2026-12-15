odt_seedBoxes = 2500;
odt_captureHoldSeconds = 0;
odt_hcTakeover = true;
diag_log text format ["[ODT] init %1 server=%2 interface=%3", diag_tickTime toFixed 3, isServer, hasInterface];
if (isServer) then {
    private _code = compile preprocessFileLineNumbers "odtServer.sqf";
    diag_log text format ["[ODT] serverCompiled %1", count str _code];
    [] spawn _code;
    if (odt_captureHoldSeconds > 0) then {
        uksf_lifecycle_participants pushBackUnique "odt";
        ["uksf_lifecycle_phase", {
            params ["_phase"];
            if (_phase isNotEqualTo "capture") exitWith {
                ["uksf_lifecycle_report", ["odt", _phase, "done"]] call CBA_fnc_localEvent;
            };
            [_phase] spawn {
                params ["_phase"];
                diag_log text format ["[ODT] captureHold %1 %2", diag_tickTime toFixed 3, odt_captureHoldSeconds];
                sleep odt_captureHoldSeconds;
                diag_log text format ["[ODT] captureRelease %1", diag_tickTime toFixed 3];
                ["uksf_lifecycle_report", ["odt", _phase, "done"]] call CBA_fnc_localEvent;
            };
        }] call CBA_fnc_addEventHandler;
    };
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
