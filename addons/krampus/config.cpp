#include "script_component.hpp"

class CfgPatches {
    class ADDON {
        name = COMPONENT_NAME;
        units[] = {
            "UKSF_KRAMPUS_SNOWMAN_RFN",
            "UKSF_KRAMPUS_SNOWMAN_MKSM",
            "UKSF_KRAMPUS_SNOWMAN_GUNNER",
            "UKSF_KRAMPUS_SNOWMAN_RFNAT",
            "UKSF_KRAMPUS_SNOWMAN_TL",
            "UKSF_KRAMPUS_SNOWMAN_PILOT",
            "UKSF_KRAMPUS_SNOWMAN_SNIPER",
            "UKSF_KRAMPUS_SNOWMAN_SPOTTER",
            "UKSF_KRAMPUS_SFSNOWMAN_RFN",
            "UKSF_KRAMPUS_SFSNOWMAN_MKSM",
            "UKSF_KRAMPUS_SFSNOWMAN_TL",
            "UKSF_KRAMPUS_SFSNOWMAN_HMG",
            "UKSF_KRAMPUS_SFSNOWMAN_SNIPER",
            "UKSF_KRAMPUS_LITTLEBIRD_ROCKET",
            "UKSF_SNOWMAN_LITTLEBIRD_ROCKET",
            "UKSF_KRAMPUS_ZAMAK",
            "UKSF_KRAMPUS_HUMVEE_M240",
            "UKSF_KRAMPUS_TIGR_PK",
            "UKSF_KRAMPUS_HUMVEE_UNARMED",
            "UKSF_KRAMPUS_LITTLEBIRD_TRANSPORT",
            "UKSF_KRAMPUS_SEARCHLIGHT",
            "UKSF_KRAMPUS_PODNOS",
            "UKSF_KRAMPUS_M2_LOW",
            "UKSF_KRAMPUS_M2",
            "UKSF_KRAMPUS_IGLA_AA",
            "UKSF_KRAMPUS_HUMVEE_TRANSPORT",
            "FF_UKSF_KRAMPUS_Flag"
        };
        weapons[] = {
            "FF_UKSF_KRAMPUS_CUP_arifle_Mk17_CQC_AFG_black_13",
            "UKSF_KRAMPUS_SFSNOWMAN_TL_uniform",
            "UKSF_KRAMPUS_SNOWMAN_PILOT_uniform",
            "FF_UKSF_KRAMPUS_CUP_arifle_G36A3_AG36_15",
            "UKSF_KRAMPUS_SNOWMAN_RFN_uniform",
            "FF_UKSF_KRAMPUS_CUP_srifle_M24_blk_9",
            "UKSF_KRAMPUS_SNOWMAN_GUNNER_uniform",
            "UKSF_KRAMPUS_SNOWMAN_SNIPER_uniform",
            "UKSF_KRAMPUS_SFSNOWMAN_RFN_uniform",
            "UKSF_KRAMPUS_SNOWMAN_MKSM_uniform",
            "FF_UKSF_KRAMPUS_MK20_black_plain_Christmas_6",
            "UKSF_KRAMPUS_SNOWMAN_TL_uniform",
            "UKSF_KRAMPUS_SNOWMAN_RFNAT_uniform",
            "UKSF_KRAMPUS_SNOWMAN_SPOTTER_uniform",
            "FF_UKSF_KRAMPUS_CUP_srifle_G22_blk_18",
            "UKSF_KRAMPUS_SFSNOWMAN_HMG_uniform",
            "FF_UKSF_KRAMPUS_MK18_Christmas_2",
            "UKSF_KRAMPUS_SFSNOWMAN_SNIPER_uniform",
            "UKSF_KRAMPUS_SFSNOWMAN_MKSM_uniform"
        };
        requiredVersion = REQUIRED_VERSION;
        requiredAddons[] = {
            "uksf_common",
            "Christmas_Wearables",
            "A3_Characters_F",
            "UK3CB_BAF_Weapons_SmallArms",
            "UK3CB_BAF_Weapons_Ammo",
            "A3_Weapons_F",
            "Snowball_Weapon",
            "UK3CB_BAF_Equipment_Vests",
            "Christmas_Clothes",
            "ace_common",
            "Christmas_WP_Textures",
            "A3_Weapons_F_Acc",
            "greenmag_main",
            "CUP_Weapons_G36",
            "CUP_Weapons_Ammunition",
            "CUP_Weapons_West_Attachments",
            "Snowball_EXP_Weapon",
            "tfw_radios_acre_ilbe",
            "A3_Weapons_F_Pistols_Pistol_Heavy_02",
            "CUP_Weapons_NVG",
            "CUP_Weapons_M24",
            "CUP_Creatures_Military_PMC",
            "CUP_Weapons_SCAR",
            "CUP_Weapons_M240",
            "A3_Weapons_F_Ammoboxes",
            "CUP_Weapons_AWM",
            "ace_spottingscope",
            "xakuda_f_xs_Snowmobile",
            "Christmas_Vehicles_GE",
            "CUP_WheeledVehicles_NewHMMWV",
            "CUP_WheeledVehicles_GAZTigr",
            "A3_Air_F_Heli_Light_01",
            "CUP_Creatures_StaticWeapons",
            "CUP_WheeledVehicles_NewM998",
            "A3_Structures_F_Mil_Flags",
            "A3_Data_F",
            "A3_Air_F",
            "A3_Soft_F"
        };
        author = QUOTE(UKSF);
        authors[] = { "Santa's Little Helpers" };
        url = URL;
        VERSION_CONFIG;
    };
};

class CfgFunctions {
    class ADDON {
        tag = QUOTE(ADDON);
        class FactionForge {
            class ff_randomApply { file = QPATHTOF(functions\fnc_ff_randomApply.sqf); };
            class ff_randomUnit { file = QPATHTOF(functions\fnc_ff_randomUnit.sqf); };
            class ff_randomInit { file = QPATHTOF(functions\fnc_ff_randomInit.sqf); postInit = 1; };
            class ff_randomEden { file = QPATHTOF(functions\fnc_ff_randomEden.sqf); };
            class ff_pylonApply { file = QPATHTOF(functions\fnc_ff_pylonApply.sqf); };
            class ff_pylonUnit { file = QPATHTOF(functions\fnc_ff_pylonUnit.sqf); };
            class ff_identityUnit { file = QPATHTOF(functions\fnc_ff_identityUnit.sqf); };
            class ff_loadoutUnit { file = QPATHTOF(functions\fnc_ff_loadoutUnit.sqf); };
            class ff_gearLock { file = QPATHTOF(functions\fnc_ff_gearLock.sqf); };
        };
    };
};

#include "Cfg3DEN.hpp"
#include "CfgEditorSubcategories.hpp"
#include "CfgFactionClasses.hpp"
#include "CfgGroups.hpp"
#include "CfgUnitInsignia.hpp"
#include "CfgVehicles.hpp"
#include "CfgWeapons.hpp"
