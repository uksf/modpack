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
    systemd-run --wait --unit="$unit" -p User=uksf -p Group=uksf -p KillMode=control-group -p RuntimeMaxSec=1100 -p WorkingDirectory="$base" /bin/bash "$base/ownercap-run.sh" "r2-$id" 20 || exit 1
    code=$(systemctl show "$unit" -p ExecMainCode --value)
    status=$(systemctl show "$unit" -p ExecMainStatus --value)
    result=$(systemctl show "$unit" -p Result --value)
    echo "END $id result=$result code=$code status=$status $(date -Is)"
    [[ $result == success && $code == 1 && $status == 0 ]] || exit 1
done
