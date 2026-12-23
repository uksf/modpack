#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Determines if any effects are needed based on diving state

    Parameter(s):
        None

    Return Value:
        None

    Example:
        call uksf_diving_fnc_handleEffects
*/

private _inWater = GVAR(inWater);

if (_inWater && GVAR(noAirTimeout) <= 0) exitWith {
    player setDamage 1;
};

GVAR(warningTextLowPressure) = ["", "!LOW AIR!"] select (_inWater && GVAR(currentPressure) < 50);

if (_inWater && GVAR(needDeepStop) && (GVAR(deepStopTime) > 1) && ((GVAR(currentDepth) + 2) <= GVAR(deepStopDepth))) then {
    player allowSprint false;
    GVAR(sprintBlocked) = true;
    GVAR(toxicDeepStopTimeout) = 180;
    GVAR(deepStopDepth) = 0;
    GVAR(deepStopTime) = 0;
    GVAR(needDeepStop) = false;
    GVAR(deepStopDone) = true;
};

if (GVAR(sprintBlocked)) then {
    GVAR(toxicDeepStopTimeout) = GVAR(toxicDeepStopTimeout) - 1;
    if (GVAR(toxicDeepStopTimeout) <= 0) then {
        player allowSprint true;
        GVAR(sprintBlocked) = false;
    };
};

if (GVAR(currentDepth) > GVAR(maxDepth)) then {
    GVAR(warningTextO2) = "!ppO2!";
    playSound QGVAR(beep);
    GVAR(toxicO2Timeout) = GVAR(toxicO2Timeout) - 1;
    if (GVAR(toxicO2Timeout) <= 0) then {
        [[1, 0, 0, 0.2], [0.001, 0.001, 0.15, 0.15], 0.09, 2, 0.1] call FUNC(applyToxicEffect);
        GVAR(toxicO2Timeout) = 2;
    };
} else {
    GVAR(warningTextO2) = "";
    GVAR(toxicO2Timeout) = 10;
};

if (_inWater && (((GVAR(decompressTime) > 0) && (GVAR(ascendRate) > 1)) || ((GVAR(currentDepth) > 10) && (GVAR(ascendRate) > 1)))) then {
    GVAR(warningTextAscendRate) = "!ASC RATE!";
    playSound QGVAR(beep);
    GVAR(toxicAscendTimeout) = GVAR(toxicAscendTimeout) - 1;
    if (GVAR(toxicAscendTimeout) <= 0) then {
        private _pain = player getVariable ["ace_medical_pain", 0];
        private _scaledPain = 0.1 * (GVAR(ascendRate) - 1);
        [player, _pain + _scaledPain] call ace_medical_fnc_adjustPainLevel;
        GVAR(toxicAscendTimeout) = 5;
    };
} else {
    GVAR(warningTextAscendRate) = "";
    GVAR(toxicAscendTimeout) = 10;
};

if (_inWater && (GVAR(decompressTime) > 0) && (GVAR(currentDepth) < (GVAR(decompressDepth) - 2.5))) then {
    GVAR(toxicDecompressionTimeout) = GVAR(toxicDecompressionTimeout) - 1;
    GVAR(warningTextDecompression) = "!DECO!";
    playSound QGVAR(beep);
    if (GVAR(toxicDecompressionTimeout) <= 0) then {
        [[1, 0, 0, 0.2], [0.001, 0.001, 0.15, 0.15], 0.09, 1, 0.1] call FUNC(applyToxicEffect);
        GVAR(toxicDecompressionTimeout) = 2;
    };
} else {
    GVAR(warningTextDecompression) = "";
    GVAR(toxicDecompressionTimeout) = 10;
};

if (GVAR(partialPressureN2) > 3.5 ) then {
    GVAR(warningTextN2) = "!ppN2!";
    GVAR(toxicN2Timeout) = GVAR(toxicN2Timeout) - 1;
    if (GVAR(toxicN2Timeout) <= 0) then {
        [[0.6, 0.3, 0.3, 0.2], [0.01, 0.01, 0.03, 0.03], 0.15, 2, 0] call FUNC(applyToxicEffect);
        GVAR(toxicN2Timeout) = 2;
    };
} else {
    GVAR(warningTextN2) = "";
    GVAR(toxicN2Timeout) = 10;
};

if (_inWater && GVAR(currentPressure) <= 0) then {
    GVAR(noAirTimeout) = GVAR(noAirTimeout) - 1;
    GVAR(warningTextLowPressure) = "!NO AIR!";
};

GVAR(warningText) = format ["%1%2%3%4%5", GVAR(warningTextO2), GVAR(warningTextN2), GVAR(warningTextAscendRate), GVAR(warningTextLowPressure), GVAR(warningTextDecompression)];
