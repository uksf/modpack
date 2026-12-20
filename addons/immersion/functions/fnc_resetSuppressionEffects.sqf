#include "script_component.hpp"
/*
    Author:
        LAxemann, Jokoho482, Tim Beswick

    Description:
        Resets suppression post-process effects and state

    Parameters:
        None

    Return value:
        None

    Example:
        call uksf_immersion_fnc_resetSuppressionEffects
*/

GVAR(suppression_suppressed) = false;

GVAR(suppression_cc) ppEffectAdjust [1, 1, 0, [0, 0, 0, 0], [1, 1, 1, 1], [1, 1, 1, 0]];
GVAR(suppression_cc) ppEffectCommit 0;

GVAR(suppression_blur) ppEffectAdjust [0];
GVAR(suppression_blur) ppEffectCommit 0;

GVAR(suppression_rBlur) ppEffectAdjust [0, 0, 0, 0];
GVAR(suppression_rBlur) ppEffectCommit 0;

GVAR(suppression_threshold) = 0;
GVAR(suppression_lastShotAt) = 0;

GVAR(suppression_impactBlur) ppEffectAdjust [0, 0, 0, 0];
GVAR(suppression_impactBlur) ppEffectCommit 0;

GVAR(suppression_impactCC) ppEffectAdjust [1, 1, 0, [0, 0, 0, 0], [1, 1, 1, 1], [1, 1, 1, 0]];
GVAR(suppression_impactCC) ppEffectCommit 0;

resetCamShake;
