if (hasInterface) then {
    [] spawn {
        waitUntil {sleep 0.5; !isNull player && {alive player}};
        waitUntil {sleep 0.5; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
        private _deadline = diag_tickTime + 240;
        waitUntil {sleep 0.5; !isNull (missionNamespace getVariable ["cap_spec_uav", objNull]) || {diag_tickTime > _deadline}};
        private _uav = missionNamespace getVariable ["cap_spec_uav", objNull];
        if (isNull _uav) exitWith {
            ["cap_spec_control", ["", "", "none"]] call CBA_fnc_serverEvent;
        };
        player addItem "B_UavTerminal";
        player linkItem "B_UavTerminal";
        player assignItem "B_UavTerminal";
        sleep 1;
        private _linked = player connectTerminalToUAV _uav;
        player remoteControl _uav;
        sleep 2;
        private _mode = 0;
        private _index = 0;
        private _control = UAVControl _uav;
        while {_index < count _control} do {
            if ((_control select _index) isEqualTo player) then {
                private _seat = _control param [_index + 1, ""];
                if (_seat isEqualTo "DRIVER") then {_mode = 2};
                if (_seat isEqualTo "GUNNER") then {_mode = 3};
            };
            _index = _index + 2;
        };
        diag_log format ["[CAPTURESPEC] uavLink %1 %2 %3", _linked, _mode, assignedItems player];
        ["cap_spec_control", [netId player, netId _uav, _mode]] call CBA_fnc_serverEvent;
        sleep 2;
        objNull remoteControl _uav;
        player connectTerminalToUAV objNull;
        sleep 3;
        call uksf_telemetry_fnc_captureStop;
        private _seal = "uksf" callExtension ["telemetrySeal", []];
        ["cap_spec_control", [netId player, netId _uav, "sealed"]] call CBA_fnc_serverEvent;
        diag_log format ["[CAPTURESPEC] client seal %1", _seal];
    };
};
