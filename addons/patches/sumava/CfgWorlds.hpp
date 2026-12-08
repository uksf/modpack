#define SUMAVA_TYPE(NAME,TYPE) \
    class NAME { \
        type = TYPE; \
    }

class CAWorld;
class brf_sumava : CAWorld {
    class Names {
        SUMAVA_TYPE(nv_budetice,"NameCity");
        SUMAVA_TYPE(nv_hradesice,"NameCity");
        SUMAVA_TYPE(nv_velkeHydcice,"NameCity");
        SUMAVA_TYPE(nv_zichovice,"NameCity");
        SUMAVA_TYPE(nc_kvilda,"NameVillage");
        class nl_hamr {
            type = "NameVillage";
            radiusA = 300;
            radiusB = 200;
        };
    };
};
