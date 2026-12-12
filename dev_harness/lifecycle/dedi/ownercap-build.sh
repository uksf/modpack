#!/bin/bash
set -euo pipefail
base=/srv/uksf/flops-perf/ownercap
altis=/srv/uksf/flops-perf/altisops
steam="/srv/uksf/steamcmd/Steam/steamapps/common/Arma 3 Server"
repo=/srv/uksf/modpack/release/Repo
srv=$base/server
mods=(@CBA_A3 @CUP_Terrains_Core @CUP_Terrains_Maps @CUP_Terrains_Maps_2 @CUP_Units @CUP_Vehicles @CUP_Weapons @Jbad @uksf @uksf_ace @uksf_acre2 @uksf_air @uksf_dependencies)

[ -f "$base/inputs/owner20.pbo" ] && [ -f "$base/inputs/owner10.pbo" ] || { echo "missing mission inputs" >&2; exit 1; }
rm -rf "$srv" "$base/cfg"
mkdir -p "$srv/mods" "$srv/mpmissions" "$srv/userconfig" "$base/cfg" "$base/runs"

for name in addons aow argo curator dta enoch expansion heli jets kart linux64 mark orange tacops tank; do
    ln -sfn "$steam/$name" "$srv/$name"
done
for name in arma3server_x64 libsteam_api.so libsteam.so libtier0_s.so libvstdlib_s.so steamclient.so; do
    cp -f "$steam/$name" "$srv/$name"
done
echo 107410 > "$srv/steam_appid.txt"

linked=0
for m in "${mods[@]}"; do
    while IFS= read -r -d '' file; do
        rel=${file#"$repo/"}
        dest="$srv/mods/${rel,,}"
        mkdir -p "$(dirname "$dest")"
        ln -f "$file" "$dest"
        linked=$((linked + 1))
    done < <(find "$repo/$m" -type f ! -name '*.zsync' -print0)
done

cp "$altis/inputs/cba_settings.sqf" "$srv/userconfig/cba_settings.sqf"

pw() { head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9'; }
joinpw=$(pw)
{
    printf 'password = "%s";\n' "$joinpw"
    printf 'passwordAdmin = "%s";\n' "$(pw)"
    printf 'serverCommandPassword = "%s";\n' "$(pw)"
    sed -e 's/\r$//' -e 's/^hostname = .*/hostname = "UKSF owner capture Linux test";/' -e '/^admins\[\]/d' \
        -e 's/template = "uksfaltisops.altis";/template = "lifecycletest.altis";/' "$altis/inputs/MainServer.cfg"
} > "$base/cfg/server.cfg"
printf '%s' "$joinpw" > "$base/cfg/join-password"
chmod 600 "$base/cfg/server.cfg" "$base/cfg/join-password"
tr -d '\r' < "$altis/inputs/perf.cfg" > "$base/cfg/perf.cfg"

echo "linked=$linked"
find "$srv/mods" -maxdepth 1 -mindepth 1 -printf '%f\n' | sort | tr '\n' ' '; echo
grep -n 'template\|verifySignatures\|headlessClients' "$base/cfg/server.cfg"
