if (hasInterface) then {
    [] spawn {
        waitUntil {sleep 0.2; !isNull player && {alive player}};
        player setPosATL [14500, 16700, 0];
        player setVelocity [0, 0, 0];
        player setOxygenRemaining 1;
        waitUntil {sleep 0.5; missionNamespace getVariable ["uksf_telemetry_captureActive", false]};
        private _deadline = diag_tickTime + 240;
        waitUntil {sleep 0.5; missionNamespace getVariable ["cap_spec_controlReady", false] || {diag_tickTime > _deadline}};
        player setPosATL [14500, 16700, 0];
        player setVelocity [0, 0, 0];
        player setOxygenRemaining 1;
        private _feet = getPosATL player;
        ["cap_spec_playerPos", [_feet, surfaceIsWater getPosASL player]] call CBA_fnc_serverEvent;
        player addItem "B_UavTerminal";
        player assignItem "B_UavTerminal";
        player linkItem "B_UavTerminal";
        sleep 0.5;
        private _uav = createVehicle ["B_UAV_01_F", (getPosATL player) vectorAdd [40, 0, 25], [], 0, "FLY"];
        createVehicleCrew _uav;
        if ((crew _uav) isNotEqualTo []) then {(crew _uav) joinSilent (group player)};
        sleep 1;
        private _linked = player connectTerminalToUAV _uav;
        player remoteControl _uav;
        if ((crew _uav) isNotEqualTo []) then {player remoteControl (crew _uav select 0)};
        player action ["SwitchToUAVDriver", _uav];
        private _mode = 0;
        private _until = diag_tickTime + 8;
        waitUntil {
            sleep 0.5;
            private _control = UAVControl _uav;
            private _index = 0;
            _mode = 0;
            while {_index < count _control} do {
                if ((_control select _index) isEqualTo player) then {
                    private _seat = _control param [_index + 1, ""];
                    if (_seat isEqualTo "DRIVER") then {_mode = 2};
                    if (_seat isEqualTo "GUNNER") then {_mode = 3};
                };
                _index = _index + 2;
            };
            _mode > 0 || {diag_tickTime > _until}
        };
        private _connected = getConnectedUAV player;
        diag_log format ["[CAPTURESPEC] uavLink %1 %2 crew=%3 connected=%4 terminal=%5 sideUav=%6 sidePlayer=%7", _linked, _mode, count crew _uav, !isNull _connected, assignedItems player find "B_UavTerminal", side _uav, side player];
        ["cap_spec_control", [netId player, netId _uav, _mode]] call CBA_fnc_serverEvent;
        sleep 3;
        player action ["BackFromUAV", _uav];
        objNull remoteControl _uav;
        player connectTerminalToUAV objNull;
        sleep 3;
        call uksf_telemetry_fnc_captureStop;
        private _seal = "uksf" callExtension ["telemetrySeal", []];
        ["cap_spec_control", [netId player, netId _uav, "sealed"]] call CBA_fnc_serverEvent;
        diag_log format ["[CAPTURESPEC] client seal %1", _seal];
    };
};
