#!/bin/bash
set -euo pipefail
base=/srv/uksf/flops-perf/ownercap
restore() { sudo -u uksf cp "$base/inputs/owner20.pbo.orig" "$base/inputs/owner20.pbo"; }
trap restore EXIT
for spec in "$@"; do
    id=${spec%%:*}
    pbo=${spec#*:}
    unit="flops-perf-ownercap-r2-$id"
    sudo -u uksf cp "$base/inputs/$pbo" "$base/inputs/owner20.pbo"
    echo "START $id $(date -Is)"
    output=$(systemd-run --wait --collect --unit="$unit" -p User=uksf -p Group=uksf -p KillMode=control-group -p RuntimeMaxSec=1100 -p WorkingDirectory="$base" /bin/bash "$base/ownercap-run.sh" "r2-$id" 20 2>&1) || { printf '%s\n' "$output"; exit 1; }
    printf '%s\n' "$output"
    [[ $output == *"Main processes terminated with: code=exited, status=0/SUCCESS"* ]] || exit 1
    if sudo -u uksf grep -aq '\[LCOWNER\] SETTLE_TIMEOUT' "$base/runs/r2-$id/server.rpt"; then
        echo "SETTLE_TIMEOUT $id"
        exit 1
    fi
    echo "END $id $(date -Is)"
done
