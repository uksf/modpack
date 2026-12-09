#!/bin/bash
base=/srv/uksf/flops-perf/ownercap
status=0
for rate in "$@"; do
    echo "$(date +%T) start r$rate" >> "$base/runs/series.log"
    bash "$base/ownercap-run.sh" "r$rate" "$rate"
    code=$?
    echo "$(date +%T) r$rate EXIT=$code" >> "$base/runs/series.log"
    [ $code -eq 0 ] || status=$code
    sleep 15
done
echo "EXIT=$status" >> "$base/runs/series.log"
exit $status
