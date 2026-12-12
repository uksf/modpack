#!/bin/bash
set -uo pipefail
id=$1
rate=$2
base=/srv/uksf/flops-perf/ownercap
srv=$base/server
out=$base/runs/$id
port=2702
api=http://127.0.0.1:9
names=(Jarvis Ultron)

mkdir -p "$out"
rm -rf "$base/profiles"
mkdir -p "$base/profiles/Main/Users/Main"
cp /srv/uksf/flops-perf/altisops/inputs/Main.Arma3Profile "$base/profiles/Main/Users/Main/Main.Arma3Profile"
rm -f "$srv"/mpmissions/*
ln -f "$base/inputs/owner$rate.pbo" "$srv/mpmissions/lifecycletest.altis.pbo"

modarg=""
for m in @cba_a3 @cup_terrains_core @cup_terrains_maps @cup_terrains_maps_2 @cup_units @cup_vehicles @cup_weapons @jbad @uksf @uksf_ace @uksf_acre2 @uksf_air @uksf_dependencies; do
    modarg+="mods/$m;"
done
joinpw=$(cat "$base/cfg/join-password")
tck=$(getconf CLK_TCK)

pids=()
samplers=()
cleanup() {
    for p in "${samplers[@]}"; do kill "$p" 2>/dev/null; done
    for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done
    sleep 5
    for p in "${pids[@]}"; do kill -9 "$p" 2>/dev/null; done
}
trap cleanup EXIT
log() { echo "$(date +%T.%N) $*" >> "$out/driver.log"; }
waitlog() {
    local file=$1 pattern=$2 pid=$3 limit=$4 start=$SECONDS
    until grep -aqE "$pattern" "$file" 2>/dev/null; do
        sleep 0.2
        kill -0 "$pid" 2>/dev/null || { log "pid $pid exited waiting for $pattern"; return 1; }
        [ $((SECONDS - start)) -lt "$limit" ] || { log "timeout waiting for $pattern in $file"; return 1; }
    done
}
sample() {
    local label=$1 pid=$2 file=$3
    for n in 0 1 2 3; do
        waitlog "$file" "\[LCOWNER\] WINDOW \S+ \S+ $n " "$pid" 1500 || return
        read -r ut st < <(awk '{print $14, $15}' "/proc/$pid/stat")
        echo "$label $pid $n $(date +%s.%N) $ut $st $tck $(grep -aoE "\[LCOWNER\] WINDOW \S+ \S+ $n \S+" "$file" | head -1 | awk '{print $NF}')" >> "$out/cpu.tsv"
    done
}

cd "$srv"
unpacked=$(find "$srv/mpmissions" -mindepth 1 -maxdepth 1 ! -name '*.pbo' -printf '%f ')
[ -z "$unpacked" ] || { log "refusing to start: unpacked mission ($unpacked)"; exit 1; }
echo "label pid boundary wall utime stime clk_tck tick" > "$out/cpu.tsv"
launch=$(printf '%s' "$id" | tr -cd 'A-Za-z0-9_-')
[ -n "$launch" ] || launch=launch
server_args=(-config="$base/cfg/server.cfg" -profiles="$base/profiles/Main" -cfg="$base/cfg/perf.cfg" -name=Main
    -port=$port -apiport=7700 -apiUrl="$api" -mod="$modarg" -bandwidthAlg=2 -hugepages -loadMissionToMemory -filePatching -limitFPS=200 -autoInit
    -uksfTelemetryServer=ownercap -uksfTelemetrySlot=dedi -uksfTelemetryLaunch="$launch")
log "server: ./arma3server_x64 ${server_args[*]}"
./arma3server_x64 "${server_args[@]}" > "$out/server.rpt" 2>&1 < /dev/null &
pids+=($!)
log "server pid ${pids[0]} rate=$rate"
waitlog "$out/server.rpt" "Mission id" "${pids[0]}" 600 || exit 1
log "mission started"

for i in 0 1; do
    hc_args=(-profiles="$base/profiles/Main${names[$i]}" -name=${names[$i]} -port=$port -apiport=$((7701 + i)) -apiUrl="$api"
        -mod="$modarg" -password=REDACTED -localhost=127.0.0.1 -connect=localhost -client -hugepages -filePatching -limitFPS=200
        -uksfTelemetryServer=ownercap -uksfTelemetrySlot="hc-$i" -uksfTelemetryLaunch="$launch")
    mkdir -p "$base/profiles/Main${names[$i]}"
    log "hc$((i + 1)): ./arma3server_x64 ${hc_args[*]}"
    hc_args[6]="-password=$joinpw"
    ./arma3server_x64 "${hc_args[@]}" > "$out/hc$((i + 1)).rpt" 2>&1 < /dev/null &
    pids+=($!)
    log "hc$((i + 1)) ${names[$i]} pid $!"
    sleep 10
done

sample server "${pids[0]}" "$out/server.rpt" & samplers+=($!)
sample hc1 "${pids[1]}" "$out/hc1.rpt" & samplers+=($!)
sample hc2 "${pids[2]}" "$out/hc2.rpt" & samplers+=($!)

for f in server hc1 hc2; do
    waitlog "$out/$f.rpt" "\[LCOWNER\] END \S+ \S+ [0-9]+ times" "${pids[0]}" 1500 || exit 1
    log "$f dump complete"
done
wait "${samplers[@]}"
samplers=()
log "done"
