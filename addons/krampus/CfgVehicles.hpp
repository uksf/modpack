class CfgVehicles {
    class All {
        class EventHandlers;
    };
    class AllVehicles: All {
    };
    class Land: AllVehicles {
    };
    class Man: Land {
    };
    class CAManBase: Man {
    };
    class Car;
    class Car_F: Car {
        class AnimationSources;
    };
    class FlagCarrier;
    class Helicopter_Base_H;
    class SoldierEB: CAManBase {
    };
    class CUP_nHMMWV_Base: Car_F {
        class AnimationSources: AnimationSources {
            class hide_rear_right_antenna;
            class hide_jerrycans;
        };
        class textureSources {
            class IonBlack;
            class USDesert;
            class USDesertPolice;
            class USWoodland;
            class IonWinter;
        };
    };
    class CUP_Tigr_Base: Car_F {
        class AnimationSources: AnimationSources {
            class hide_tow_rope;
            class hide_antenna_large;
            class hide_roof_rung;
            class hide_fueltanks;
            class hide_ReserveWheel;
        };
    };
    class Heli_Light_01_base_F: Helicopter_Base_H {
        class TextureSources {
            class Blue;
            class Red;
            class Ion;
            class BlueLine;
            class Digital;
            class Elliptical;
            class Furious;
            class Graywatcher;
            class Jeans;
            class Light;
            class Shadow;
            class Sheriff;
            class Speedy;
            class Sunset;
            class Vrana;
            class Wasp;
            class Wave;
        };
    };
    class O_Soldier_base_F: SoldierEB {
    };
    class B_Carryall_blk;
    class CUP_B_2b14_82mm_ACR;
    class CUP_B_Igla_AA_pod_AFU;
    class CUP_B_M2StaticMG_AFU;
    class CUP_B_SearchLight_static_ACR;
    class CUP_nM1025_M240_Base: CUP_nHMMWV_Base {
        class textureSources {
            class IonBlack;
            class USDesert;
            class USDesertPolice;
            class USWoodland;
            class IonWinter;
        };
    };
    class CUP_nM1025_Unarmed_Base: CUP_nHMMWV_Base {
    };
    class CUP_nM1038_Base: CUP_nHMMWV_Base {
        class AnimationSources {
            class hide_rear_right_antenna;
            class hide_spare_wheel;
        };
        class textureSources {
            class IonBlack;
            class USDesert;
            class USWoodland;
            class USWoodlandOliveTarp;
            class IonWinter;
        };
    };
    class CUP_Tigr_STS_PK_Base: CUP_Tigr_Base {
        class AnimationSources: AnimationSources {
            class hide_pkm_shield;
        };
    };
    class Heli_Light_01_armed_base_F: Heli_Light_01_base_F {
    };
    class Heli_Light_01_unarmed_base_F: Heli_Light_01_base_F {
    };
    class O_Soldier_VR_F: O_Soldier_base_F {
    };
    class tfw_ilbe_blade_b;
    class B_Heli_Light_01_F: Heli_Light_01_unarmed_base_F {
    };
    class CUP_B_M2StaticMG_MiniTripod_AFU;
    class CUP_B_nM1025_M240_USA_DES: CUP_nM1025_M240_Base {
    };
    class CUP_B_nM1025_Unarmed_USA_DES: CUP_nM1025_Unarmed_Base {
    };
    class CUP_B_nM1038_USA_DES: CUP_nM1038_Base {
    };
    class CUP_Tigr_233014_PK_Base: CUP_Tigr_STS_PK_Base {
    };
    class Heli_Light_01_dynamicLoadout_base_F: Heli_Light_01_armed_base_F {
    };
    class xs_Snowmobile_combat;
    class B_Heli_Light_01_dynamicLoadout_F: Heli_Light_01_dynamicLoadout_base_F {
    };
    class CUP_O_Tigr_233014_PK_RU: CUP_Tigr_233014_PK_Base {
    };
    class AH_9_Christmas_01: B_Heli_Light_01_dynamicLoadout_F {
    };
    class Truck_02_transport_F_Christmas;
    class UKSF_KRAMPUS_SFSNOWMAN_TL_pack: tfw_ilbe_blade_b {
        scope = 1;
        author = "Santa's Little Helpers";
        class TransportMagazines {
            class _m0 {magazine = "1Rnd_HE_Grenade_shell"; count = 4;};
            class _m1 {magazine = "UK3CB_BAF_1Rnd_SmokePurple_Grenade_shell"; count = 2;};
        };
        class TransportItems {
        };
        class TransportWeapons {
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_HMG_pack: B_Carryall_blk {
        scope = 1;
        author = "Santa's Little Helpers";
        class TransportMagazines {
            class _m0 {magazine = "150Rnd_762x51_Box"; count = 3;};
        };
        class TransportItems {
        };
        class TransportWeapons {
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_RFN: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Rifleman";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_RFN_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"UK3CB_BAF_L85A2_RIS_W", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"UK3CB_BAF_L85A2_RIS_W", "Binocular", "Throw", "Put"};
        magazines[] = {"UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_Weapon", "Snowball_Weapon"};
        respawnMagazines[] = {"UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_Weapon", "Snowball_Weapon"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_random[] = {{"headgear", {{"Snowman_Enemy_Wearable_M", 10}, {"Snowman_Enemy_Wearable", 5}}}};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"UK3CB_BAF_L85A2_RIS_W", "", "", "", {"UK3CB_BAF_556_30Rnd", 30}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SNOWMAN_RFN_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"UK3CB_BAF_556_30Rnd", 5, 30}, {"Snowball_Weapon", 2, 1}}}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_MKSM: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Marksman";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_MKSM_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_MK18_Christmas_2", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_MK18_Christmas_2", "Binocular", "Throw", "Put"};
        magazines[] = {"20Rnd_762x51_Mag", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "SmokeShell", "SmokeShell"};
        respawnMagazines[] = {"20Rnd_762x51_Mag", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "SmokeShell", "SmokeShell"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap", "ItemRadio", "ItemCompass"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap", "ItemRadio", "ItemCompass"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"MK18_Christmas", "", "", "optic_MRCO", {"20Rnd_762x51_Mag", 20}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SNOWMAN_MKSM_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"ace_20rnd_762x51_mag_tracer", 6, 20}, {"SmokeShell", 2, 1}}}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "ItemRadio", "ItemCompass", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_GUNNER: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Machine Gunner";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_GUNNER_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"CUP_arifle_MG36", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"CUP_arifle_MG36", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "Snowball_Weapon", "Snowball_Weapon", "SmokeShell", "SmokeShell"};
        respawnMagazines[] = {"CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "CUP_100Rnd_556x45_BetaCMag", "Snowball_Weapon", "Snowball_Weapon", "SmokeShell", "SmokeShell"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_random[] = {{"headgear", {{"Snowman_Enemy_Wearable_M", 5}, {"Snowman_Enemy_Wearable", 10}}}};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_arifle_MG36", "", "", "", {"CUP_100Rnd_556x45_BetaCMag", 100}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SNOWMAN_GUNNER_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"CUP_100Rnd_556x45_BetaCMag", 4, 100}, {"Snowball_Weapon", 2, 1}, {"SmokeShell", 2, 1}}}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_RFNAT: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Rifleman (AT)";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_RFNAT_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"UK3CB_BAF_L85A2_RIS_W", "launch_RPG32_ghex_F_Christmas", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"UK3CB_BAF_L85A2_RIS_W", "launch_RPG32_ghex_F_Christmas", "Binocular", "Throw", "Put"};
        magazines[] = {"UK3CB_BAF_556_30Rnd", "RPG32_HE_F", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_Weapon", "Snowball_Weapon"};
        respawnMagazines[] = {"UK3CB_BAF_556_30Rnd", "RPG32_HE_F", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_Weapon", "Snowball_Weapon"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_random[] = {{"headgear", {{"Snowman_Enemy_Wearable_M", 10}, {"Snowman_Enemy_Wearable", 5}}}};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"UK3CB_BAF_L85A2_RIS_W", "", "", "", {"UK3CB_BAF_556_30Rnd", 30}, {}, ""}, {"launch_RPG32_ghex_F_Christmas", "", "", "", {"RPG32_HE_F", 1}, {}, ""}, {}, {"UKSF_KRAMPUS_SNOWMAN_RFNAT_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"UK3CB_BAF_556_30Rnd", 5, 30}, {"Snowball_Weapon", 2, 1}}}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_TL: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Team Leader";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_TL_uniform";
        backpack = "tfw_ilbe_w";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_MK20_black_plain_Christmas_6", "ZUBR_F_Christmas", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_MK20_black_plain_Christmas_6", "ZUBR_F_Christmas", "Binocular", "Throw", "Put"};
        magazines[] = {"30Rnd_556x45_Stanag", "6Rnd_45ACP_Cylinder", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_EXP_Weapon", "SmokeShell", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder"};
        respawnMagazines[] = {"30Rnd_556x45_Stanag", "6Rnd_45ACP_Cylinder", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "UK3CB_BAF_556_30Rnd", "Snowball_EXP_Weapon", "SmokeShell", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable", "ItemMap", "ItemRadio", "ItemCompass"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable", "ItemMap", "ItemRadio", "ItemCompass"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"MK20_black_plain_Christmas", "", "", "CUP_optic_Eotech553_Black", {"30Rnd_556x45_Stanag", 30}, {}, ""}, {}, {"ZUBR_F_Christmas", "", "", "", {"6Rnd_45ACP_Cylinder", 6}, {}, ""}, {"UKSF_KRAMPUS_SNOWMAN_TL_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"UK3CB_BAF_556_30Rnd", 5, 30}, {"Snowball_EXP_Weapon", 1, 1}, {"SmokeShell", 1, 1}, {"6Rnd_45ACP_Cylinder", 2, 6}}}, {"tfw_ilbe_w", {}}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "ItemRadio", "ItemCompass", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_PILOT: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Pilot";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_PILOT_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"hgun_Pistol_heavy_02_F", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"hgun_Pistol_heavy_02_F", "Binocular", "Throw", "Put"};
        magazines[] = {"6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "SmokeShell", "SmokeShell"};
        respawnMagazines[] = {"6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "6Rnd_45ACP_Cylinder", "SmokeShell", "SmokeShell"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"Snowman_Enemy_Wearable_M", "ItemMap", "ItemGPS", "ItemCompass", "ItemWatch", "CUP_NVG_PVS14_Hide"};
        respawnLinkedItems[] = {"Snowman_Enemy_Wearable_M", "ItemMap", "ItemGPS", "ItemCompass", "ItemWatch", "CUP_NVG_PVS14_Hide"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_random[] = {{"headgear", {{"Snowman_Enemy_Wearable_M", 10}, {"Snowman_Enemy_Wearable", 5}}}};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{}, {}, {"hgun_Pistol_heavy_02_F", "", "", "", {"6Rnd_45ACP_Cylinder", 6}, {}, ""}, {"UKSF_KRAMPUS_SNOWMAN_PILOT_uniform", {{"6Rnd_45ACP_Cylinder", 3, 6}, {"SmokeShell", 2, 1}}}, {}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "ItemGPS", "", "ItemCompass", "ItemWatch", "CUP_NVG_PVS14_Hide"}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_SNIPER: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Sniper";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_SNIPER_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_CUP_srifle_M24_blk_9", "45ACP_BLK_F_Christmas", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_CUP_srifle_M24_blk_9", "45ACP_BLK_F_Christmas", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_5Rnd_762x51_M24", "11Rnd_45ACP_Mag", "11Rnd_45ACP_Mag", "11Rnd_45ACP_Mag", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24"};
        respawnMagazines[] = {"CUP_5Rnd_762x51_M24", "11Rnd_45ACP_Mag", "11Rnd_45ACP_Mag", "11Rnd_45ACP_Mag", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24", "CUP_5Rnd_762x51_M24"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap", "ItemCompass"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_Osprey_Winter", "Snowman_Enemy_Wearable_M", "ItemMap", "ItemCompass"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_srifle_M24_blk", "", "", "optic_LRPS", {"CUP_5Rnd_762x51_M24", 5}, {}, ""}, {}, {"45ACP_BLK_F_Christmas", "", "", "", {"11Rnd_45ACP_Mag", 15}, {}, ""}, {"UKSF_KRAMPUS_SNOWMAN_SNIPER_uniform", {}}, {"UK3CB_BAF_V_Osprey_Winter", {{"11Rnd_45ACP_Mag", 2, 15}, {"CUP_5Rnd_762x51_M24", 6, 5}}}, {}, "Snowman_Enemy_Wearable_M", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "ItemCompass", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SNOWMAN_SPOTTER: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Spotter";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c1";
        uniformClass = "UKSF_KRAMPUS_SNOWMAN_SPOTTER_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\snowman_nice_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_MK18_Christmas_2", "Rangefinder", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_MK18_Christmas_2", "Rangefinder", "Throw", "Put"};
        magazines[] = {"20Rnd_762x51_Mag", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer"};
        respawnMagazines[] = {"20Rnd_762x51_Mag", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer", "ace_20rnd_762x51_mag_tracer"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"UK3CB_BAF_V_PLCE_Webbing_Plate_Winter", "Snowman_Enemy_Wearable", "ItemMap", "ItemGPS", "ItemCompass", "ItemWatch"};
        respawnLinkedItems[] = {"UK3CB_BAF_V_PLCE_Webbing_Plate_Winter", "Snowman_Enemy_Wearable", "ItemMap", "ItemGPS", "ItemCompass", "ItemWatch"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"MK18_Christmas", "", "", "optic_MRCO", {"20Rnd_762x51_Mag", 20}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SNOWMAN_SPOTTER_uniform", {{"ace_20rnd_762x51_mag_tracer", 4, 20}}}, {"UK3CB_BAF_V_PLCE_Webbing_Plate_Winter", {}}, {}, "Snowman_Enemy_Wearable", "", {"Rangefinder", "", "", "", {}, {}, ""}, {"ItemMap", "ItemGPS", "", "ItemCompass", "ItemWatch", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_RFN: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "SF Rifleman";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c29";
        uniformClass = "UKSF_KRAMPUS_SFSNOWMAN_RFN_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"CUP_arifle_G36C", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"CUP_arifle_G36C", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell"};
        respawnMagazines[] = {"CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        respawnLinkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_arifle_G36C", "", "", "", {"CUP_30Rnd_556x45_G36", 30}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SFSNOWMAN_RFN_uniform", {}}, {"CUP_V_PMC_CIRAS_Black_Empty", {{"CUP_30Rnd_556x45_G36", 5, 30}, {"Snowball_EXP_Weapon", 2, 1}, {"SmokeShell", 2, 1}}}, {}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_MKSM: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "SF Marksman";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c29";
        uniformClass = "UKSF_KRAMPUS_SFSNOWMAN_MKSM_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_CUP_arifle_Mk17_CQC_AFG_black_13", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_CUP_arifle_Mk17_CQC_AFG_black_13", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_20Rnd_762x51_B_SCAR_bkl", "SmokeShell", "SmokeShell", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl"};
        respawnMagazines[] = {"CUP_20Rnd_762x51_B_SCAR_bkl", "SmokeShell", "SmokeShell", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl", "CUP_20Rnd_762x51_B_SCAR_bkl"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        respawnLinkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_arifle_Mk17_CQC_AFG_black", "muzzle_snds_B", "", "CUP_optic_AIMM_M68_BLK", {"CUP_20Rnd_762x51_B_SCAR_bkl", 20}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SFSNOWMAN_MKSM_uniform", {}}, {"CUP_V_PMC_CIRAS_Black_Empty", {{"SmokeShell", 2, 1}, {"CUP_20Rnd_762x51_B_SCAR_bkl", 4, 20}}}, {}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_TL: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "SF Team Lead";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c29";
        uniformClass = "UKSF_KRAMPUS_SFSNOWMAN_TL_uniform";
        backpack = "UKSF_KRAMPUS_SFSNOWMAN_TL_pack";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_CUP_arifle_G36A3_AG36_15", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_CUP_arifle_G36A3_AG36_15", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_30Rnd_556x45_G36", "1Rnd_HE_Grenade_shell", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36"};
        respawnMagazines[] = {"CUP_30Rnd_556x45_G36", "1Rnd_HE_Grenade_shell", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36", "CUP_30Rnd_556x45_G36"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        respawnLinkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_arifle_G36A3_AG36", "", "", "CUP_optic_HensoldtZO_RDS", {"CUP_30Rnd_556x45_G36", 30}, {"1Rnd_HE_Grenade_shell", 1}, ""}, {}, {}, {"UKSF_KRAMPUS_SFSNOWMAN_TL_uniform", {}}, {"CUP_V_PMC_CIRAS_Black_Empty", {{"Snowball_EXP_Weapon", 2, 1}, {"SmokeShell", 2, 1}, {"CUP_30Rnd_556x45_G36", 5, 30}}}, {"UKSF_KRAMPUS_SFSNOWMAN_TL_pack", {{"1Rnd_HE_Grenade_shell", 4, 1}, {"UK3CB_BAF_1Rnd_SmokePurple_Grenade_shell", 2, 1}}}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_HMG: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "SF Heavy Gunner";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c29";
        uniformClass = "UKSF_KRAMPUS_SFSNOWMAN_HMG_uniform";
        backpack = "UKSF_KRAMPUS_SFSNOWMAN_HMG_pack";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"CUP_lmg_FNMAG_RIS_modern", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"CUP_lmg_FNMAG_RIS_modern", "Binocular", "Throw", "Put"};
        magazines[] = {"150Rnd_762x51_Box", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell"};
        respawnMagazines[] = {"150Rnd_762x51_Box", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell"};
        items[] = {};
        respawnItems[] = {};
        linkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        respawnLinkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_lmg_FNMAG_RIS_modern", "", "", "", {"150Rnd_762x51_Box", 150}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SFSNOWMAN_HMG_uniform", {}}, {"CUP_V_PMC_CIRAS_Black_Empty", {{"Snowball_EXP_Weapon", 2, 1}, {"SmokeShell", 2, 1}}}, {"UKSF_KRAMPUS_SFSNOWMAN_HMG_pack", {{"150Rnd_762x51_Box", 3, 150}}}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_SFSNOWMAN_SNIPER: O_Soldier_VR_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "SF Sniper";
        side = 0;
        modelSides[] = {0, 1, 2, 3};
        faction = "FF_UKSF_KRAMPUS";
        editorSubcategory = "FF_UKSF_KRAMPUS_c29";
        uniformClass = "UKSF_KRAMPUS_SFSNOWMAN_SNIPER_uniform";
        backpack = "";
        model = "\A3\Characters_F_Exp\BLUFOR\B_CTRG_Soldier_01_F.p3d";
        hiddenSelections[] = {"camo", "insignia"};
        hiddenSelectionsTextures[] = {"\Christmas_Clothes\data\ClothesStealthReindeer_co.paa"};
        hiddenSelectionsMaterials[] = {};
        weapons[] = {"FF_UKSF_KRAMPUS_CUP_srifle_G22_blk_18", "Binocular", "Throw", "Put"};
        respawnWeapons[] = {"FF_UKSF_KRAMPUS_CUP_srifle_G22_blk_18", "Binocular", "Throw", "Put"};
        magazines[] = {"CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22"};
        respawnMagazines[] = {"CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "Snowball_EXP_Weapon", "Snowball_EXP_Weapon", "SmokeShell", "SmokeShell", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22", "CUP_5Rnd_762x67_G22"};
        items[] = {"ACE_SpottingScope"};
        respawnItems[] = {"ACE_SpottingScope"};
        linkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        respawnLinkedItems[] = {"CUP_V_PMC_CIRAS_Black_Empty", "Snowman_Enemy_Wearable", "ItemMap"};
        headgearList[] = {};
        allowedHeadgear[] = {};
        allowedHeadgearB[] = {};
        allowedFacewear[] = {};
        identityTypes[] = {"LanguagePERVR_F", "Head_TK"};
        FF_identity[] = {"", "ACE_NoVoice", 0, "Snowman"};
        FF_insignia = "FF_UKSF_KRAMPUS_insignia";
        FF_loadout[] = {{"CUP_srifle_G22_blk", "CUP_muzzle_snds_AWM", "", "CUP_optic_LeupoldMk4", {"CUP_5Rnd_762x67_G22", 5}, {}, ""}, {}, {}, {"UKSF_KRAMPUS_SFSNOWMAN_SNIPER_uniform", {{"ACE_SpottingScope", 1}, {"CUP_5Rnd_762x67_G22", 2, 5}}}, {"CUP_V_PMC_CIRAS_Black_Empty", {{"Snowball_EXP_Weapon", 2, 1}, {"SmokeShell", 2, 1}, {"CUP_5Rnd_762x67_G22", 4, 5}}}, {}, "Snowman_Enemy_Wearable", "", {"Binocular", "", "", "", {}, {}, ""}, {"ItemMap", "", "", "", "", ""}};
        class EventHandlers: EventHandlers {
            init = "if (local (_this select 0)) then {[_this select 0, true] call uksf_krampus_fnc_ff_loadoutUnit};";
        };
    };
    class UKSF_KRAMPUS_LITTLEBIRD_ROCKET: xs_Snowmobile_combat {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Snowmobile";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        editorSubcategory = "EdSubcat_Cars";
        hiddenSelectionsTextures[] = {"xakuda_f\xs_snowmobile\data\body_camo.paa", "xakuda_f\xs_snowmobile\data\koja_camo.paa"};
        textureList[] = {};
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_SNOWMAN_LITTLEBIRD_ROCKET: AH_9_Christmas_01 {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Little Bird (Rockets)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_PILOT";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_PILOT"};
        editorSubcategory = "EdSubcat_Helicopters";
        hiddenSelectionsTextures[] = {"a3\air_f\heli_light_01\data\skins\heli_light_01_ext_sunset_co.paa", ""};
        textureList[] = {"Sunset", 1};
        animationList[] = {"AddTread_Short", 0, "AddTread", 0};
        class textureSources: textureSources {
            class Blue: Blue {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Red: Red {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Ion: Ion {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class BlueLine: BlueLine {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Digital: Digital {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Elliptical: Elliptical {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Furious: Furious {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Graywatcher: Graywatcher {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Jeans: Jeans {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Light: Light {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Shadow: Shadow {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Sheriff: Sheriff {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Speedy: Speedy {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Sunset: Sunset {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Vrana: Vrana {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Wasp: Wasp {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Wave: Wave {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_ZAMAK: Truck_02_transport_F_Christmas {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Zamak";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        editorSubcategory = "EdSubcat_Cars";
        hiddenSelectionsTextures[] = {"christmas_vehicles\data\textures\truck_kab_christmas_co.paa", "christmas_vehicles\data\textures\truck_kuz_christmas_co.paa"};
        textureList[] = {"Zamak_Christmas_Texture", 1};
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_HUMVEE_M240: CUP_B_nM1025_M240_USA_DES {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Humvee (M240)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        hiddenSelectionsTextures[] = {"cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\body_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\roof_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\snorkel_mesh_ca.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\attachments_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_detail_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\weaponmount_co.paa", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,1)", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)"};
        textureList[] = {"White", 1};
        animationList[] = {"hide_front_left_antenna", 1, "hide_front_right_antenna", 0, "hide_trunk", 0, "hide_rear_left_antenna", 1, "hide_rear_right_antenna", 1, "hide_left_mirror", 0, "hide_right_mirror", 0, "hide_brushguard", 1, "hide_blue_force_tracker", 1, "hide_jerrycans", 1, "hide_spare_wheel", 1, "hide_spare_wheel_mount", 1, "hide_door_front_left", 0, "hide_door_front_right", 0, "hide_door_rear_left", 0, "hide_door_rear_right", 0, "hide_ammo_cans", 1, "hide_cip", 1, "hide_rear_view_camera", 1, "hide_radio_small", 0, "hide_radio_large", 1, "hide_old_front_bumper", 1, "hide_old_rear_bumper", 1};
        class textureSources: textureSources {
            class IonBlack: IonBlack {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
            class USDesert: USDesert {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USDesertPolice: USDesertPolice {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USWoodland: USWoodland {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class IonWinter: IonWinter {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_TIGR_PK: CUP_O_Tigr_233014_PK_RU {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "GAZ Tigr STS (Camo/PK)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        hiddenSelectionsTextures[] = {"cup\wheeledvehicles\cup_wheeledvehicles_tigr\data\camo\ru_winter\carbody_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_tigr\data\camo\ru_winter\hoodold_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_tigr\data\camo\ru_winter\grille_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_tigr\data\camo\ru_winter\extraparts_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_tigr\data\camo\ru_winter\roofnew_co.paa", "#(argb,1,1,1)color(0,0,0,0)", "#(argb,1,1,1)color(0,0,0,0)", "#(argb,1,1,1)color(0,0,0,0)"};
        textureList[] = {"RU_Winter", 1};
        animationList[] = {"hide_turret_shield", 1, "hide_pkm_shield", 1, "hide_RoofCarrier", 1, "hide_Gear_1", 1, "hide_Gear_2", 1, "hide_Gear_3", 1, "hide_tow_rope", 1, "hide_antenna_group", 1, "hide_antenna_large", 1, "hide_tools", 0, "hide_Hoist", 1, "hide_roof_rung", 1, "hide_fueltanks", 0, "hide_reseve_wheel_mount", 0, "hide_ReserveWheel", 1, "hide_Front_Bumper", 0};
        class AnimationSources: AnimationSources {
            class hide_pkm_shield: hide_pkm_shield {initPhase = 1;};
            class hide_tow_rope: hide_tow_rope {initPhase = 1;};
            class hide_antenna_large: hide_antenna_large {initPhase = 1;};
            class hide_roof_rung: hide_roof_rung {initPhase = 1;};
            class hide_fueltanks: hide_fueltanks {initPhase = 0;};
            class hide_ReserveWheel: hide_ReserveWheel {initPhase = 1;};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_HUMVEE_UNARMED: CUP_B_nM1025_Unarmed_USA_DES {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Humvee (Unarmed)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        hiddenSelectionsTextures[] = {"cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\body_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\roof_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\snorkel_mesh_ca.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\attachments_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_detail_co.paa", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,1)", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)"};
        textureList[] = {"White", 1};
        animationList[] = {"hide_front_left_antenna", 1, "hide_front_right_antenna", 0, "hide_trunk", 0, "hide_rear_left_antenna", 1, "hide_rear_right_antenna", 0, "hide_left_mirror", 0, "hide_right_mirror", 0, "hide_brushguard", 1, "hide_blue_force_tracker", 1, "hide_jerrycans", 0, "hide_spare_wheel", 1, "hide_spare_wheel_mount", 1, "hide_door_front_left", 0, "hide_door_front_right", 0, "hide_door_rear_left", 0, "hide_door_rear_right", 0, "hide_ammo_cans", 1, "hide_cip", 1, "hide_rear_view_camera", 1, "hide_radio_small", 0, "hide_radio_large", 1, "hide_old_front_bumper", 1, "hide_old_rear_bumper", 1};
        class AnimationSources: AnimationSources {
            class hide_rear_right_antenna: hide_rear_right_antenna {initPhase = 0;};
            class hide_jerrycans: hide_jerrycans {initPhase = 0;};
        };
        class textureSources: textureSources {
            class IonBlack: IonBlack {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
            class USDesert: USDesert {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USDesertPolice: USDesertPolice {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USWoodland: USWoodland {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class IonWinter: IonWinter {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_LITTLEBIRD_TRANSPORT: B_Heli_Light_01_F {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Little Bird (Transport)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_PILOT";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_PILOT"};
        hiddenSelectionsTextures[] = {"a3\air_f\heli_light_01\data\skins\heli_light_01_ext_sunset_co.paa", ""};
        textureList[] = {"Sunset", 1};
        animationList[] = {"AddBenches", 1, "AddTread", 1, "AddBackseats", 1, "AddHoldingFrame", 0, "BenchL_Up", 0, "BenchR_Up", 0, "AddTread_Short", 0};
        class textureSources: textureSources {
            class Blue: Blue {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Red: Red {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Ion: Ion {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class BlueLine: BlueLine {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Digital: Digital {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Elliptical: Elliptical {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Furious: Furious {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Graywatcher: Graywatcher {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Jeans: Jeans {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Light: Light {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Shadow: Shadow {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Sheriff: Sheriff {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Speedy: Speedy {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Sunset: Sunset {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Vrana: Vrana {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Wasp: Wasp {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
            class Wave: Wave {factions[] = {"BLU_F", "FF_UKSF_KRAMPUS"};};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class UKSF_KRAMPUS_SEARCHLIGHT: CUP_B_SearchLight_static_ACR {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Search Light";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        textureList[] = {};
    };
    class UKSF_KRAMPUS_PODNOS: CUP_B_2b14_82mm_ACR {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Podnos 2B14 Mortar";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        textureList[] = {};
    };
    class UKSF_KRAMPUS_M2_LOW: CUP_B_M2StaticMG_MiniTripod_AFU {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "M2 Machine Gun (Lowered)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        textureList[] = {};
    };
    class UKSF_KRAMPUS_M2: CUP_B_M2StaticMG_AFU {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "M2 Machine Gun";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        textureList[] = {};
    };
    class UKSF_KRAMPUS_IGLA_AA: CUP_B_Igla_AA_pod_AFU {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Igla AA Pod";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        textureList[] = {};
    };
    class UKSF_KRAMPUS_HUMVEE_TRANSPORT: CUP_B_nM1038_USA_DES {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Humvee (Transport)";
        side = 0;
        faction = "FF_UKSF_KRAMPUS";
        crew = "UKSF_KRAMPUS_SNOWMAN_RFN";
        typicalCargo[] = {"UKSF_KRAMPUS_SNOWMAN_RFN"};
        hiddenSelectionsTextures[] = {"cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\body_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newm998\data\un_white\roof_998_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\un_white\snorkel_mesh_ca.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\attachments_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\interior_detail_co.paa", "cup\wheeledvehicles\cup_wheeledvehicles_newm998\data\un_white\rear_998_co.paa", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,0)", "#(argb,8,8,3)color(0,0,0,1)", "cup\wheeledvehicles\cup_wheeledvehicles_newhmmwv\data\chassis_co.paa", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)", "#(argb,8,8,3)color(0,0,0,1)"};
        textureList[] = {"White", 1};
        animationList[] = {"hide_rear_left_antenna", 1, "hide_rear_right_antenna", 0, "hide_left_mirror", 0, "hide_right_mirror", 0, "hide_brushguard", 1, "hide_blue_force_tracker", 1, "hide_jerrycans", 1, "hide_spare_wheel", 0, "hide_spare_wheel_mount", 1, "hide_door_front_left", 0, "hide_door_front_right", 0, "hide_cip", 1, "hide_rear_view_camera", 1, "hide_radio_small", 0, "hide_radio_large", 1, "hide_old_front_bumper", 1, "hide_old_rear_bumper", 1, "hide_rear_tarp", 0, "hide_rear_tarp_holder", 0, "hide_middle_tarp", 0, "hide_middle_wall", 0, "hide_front_roof", 0, "hide_bench_rotate", 0, "unhide_Deployment_1", 0, "unhide_Deployment_2", 0};
        class AnimationSources: AnimationSources {
            class hide_rear_right_antenna: hide_rear_right_antenna {initPhase = 0;};
            class hide_spare_wheel: hide_spare_wheel {initPhase = 0;};
        };
        class textureSources: textureSources {
            class IonBlack: IonBlack {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
            class USDesert: USDesert {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USWoodland: USWoodland {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class USWoodlandOliveTarp: USWoodlandOliveTarp {factions[] = {"CUP_B_US_Army", "FF_UKSF_KRAMPUS"};};
            class IonWinter: IonWinter {factions[] = {"CUP_I_PMC_ION", "FF_UKSF_KRAMPUS"};};
        };
        class TransportWeapons {
        };
        class TransportMagazines {
        };
        class TransportItems {
        };
        class TransportBackpacks {
        };
    };
    class FF_UKSF_KRAMPUS_Flag: FlagCarrier {
        author = "Santa's Little Helpers";
        scope = 2;
        scopeCurator = 2;
        displayName = "Flag (Krampus' Minions)";
        editorCategory = "FF_UKSF_KRAMPUS";
        editorSubcategory = "EdSubcat_Flags";
        class EventHandlers {
            init = "(_this select 0) setFlagTexture '\u\uksf\addons\krampus\data\flag.paa'";
        };
    };
};
