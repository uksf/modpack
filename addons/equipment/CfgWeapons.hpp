class CfgWeapons {
    class ACE_ItemCore;
    class CBA_MiscItem_ItemInfo;
    class GVAR(thermalBeacon) : ACE_ItemCore {
        author = "UKSF";
        scope = 2;
        scopeArsenal = 2;
        displayName = "Thermal Beacon";
        descriptionShort = "Helmet-mounted heat source that flashes in thermal sights. Invisible to the eye and to night vision.";
        model = "\z\ace\addons\attach\data\ace_IRStrobe.p3d";
        picture = "\z\ace\addons\attach\UI\irstrobe_item.paa";
        class ItemInfo : CBA_MiscItem_ItemInfo {
            mass = 1;
        };
    };
};
