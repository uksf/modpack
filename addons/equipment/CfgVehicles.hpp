// Generated with https://github.com/acemod/ACE3/blob/master/optionals/nouniformrestrictions/functions/fnc_exportConfig.sqf
class CfgVehicles {
    class B_Soldier_03_f;
    class SoldierWB;
    class Civilian_F;
    class B_engineer_F;
    class I_ghillie_base_F;
    class B_Soldier_05_f;

    class Man;
    class CAManBase : Man {
        class ACE_SelfActions {
            class ACE_Equipment {
                class GVAR(thermalBeaconOn) {
                    displayName = "Thermal Beacon On";
                    condition = QUOTE(!(_player getVariable [ARR_2(QQGVAR(thermalBeacon),false)]) && {QQGVAR(thermalBeacon) in ([ARR_2(_player,QQGVAR(thermalBeacon))] call ace_common_fnc_hasItem)});
                    statement = QUOTE([ARR_2(_player,true)] call FUNC(setThermalBeacon));
                    exceptions[] = { "isNotInside", "isNotSitting", "isNotSwimming" };
                    showDisabled = 0;
                };
                class GVAR(thermalBeaconOff) {
                    displayName = "Thermal Beacon Off";
                    condition = QUOTE(_player getVariable [ARR_2(QQGVAR(thermalBeacon),false)]);
                    statement = QUOTE([ARR_2(_player,false)] call FUNC(setThermalBeacon));
                    exceptions[] = { "isNotInside", "isNotSitting", "isNotSwimming" };
                    showDisabled = 0;
                };
            };
        };
    };

    class Multicam_black_Casual_uniform : B_Soldier_03_f {
        modelSides[] = { 6 };
    };
    class CUP_BAF_Soldier_DPM_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_BAF_Soldier_DDPM_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_BAF_Soldier_MTP_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_GER_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_NAPA_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_PMC_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_PMC_Soldier_Winter_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_RUS_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_TK_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_TKI_Insurgent_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_TKG_Guerrilla_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_USMC_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_FR_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Civil_Chernarus_Base : Civilian_F {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Civil_Takistan_Base : Civilian_F {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_ACR_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_CDF_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_UNO_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_OPFINS_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_RACS_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_SLA_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_USA_Soldier_ACU_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_USA_Soldier_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_HIL_Reservist_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_HIL_Recon_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_HIL_Man_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class CUP_Creatures_Military_HIL_SF_Base : SoldierWB {
        modelSides[] = { 6 };
    };
    class UK3CB_BAF_Crew_RTR_Base : B_engineer_F {
        modelSides[] = { 6 };
    };
    class I_ghillie_lsh_F : I_ghillie_base_F {
        modelSides[] = { 6 };
    };
    class B_Pilot_F : B_Soldier_05_f {
        modelSides[] = { 6 };
    };
};
