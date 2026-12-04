#!/bin/sh
# Runs every suite against the built app and prints one line per suite (failures and the pass count).
# Sample SCM / EQD files are read from SCM_DIR / EQD_DIR (defaults: ~/scm, ~/eqd).
cd "$(dirname "$0")/.."; H=${1:-dist/index.html}; SCM=${SCM_DIR:-$HOME/scm}; EQD=${EQD_DIR:-$HOME/eqd}
q() { grep -E '^FAIL|pass$|passed$|ALL [0-9]+ PASS|Error|error' | grep -v '^PASS ' | head -6; }
for t in gcs-ui cost-source feed-rates tab-totals scale-infl readiness discounts confidence scorecard \
         declutter review-fixes export-check export-html isolation; do
  echo "$t: $(timeout 400 node test/$t.js $H 2>&1 | q)"; done
echo "eqd: $(timeout 300 node test/eqd-ui.js $H $EQD/feed-eqd.xlsx 2>&1 | q)"
echo "scm-ui: $(timeout 300 node test/scm-ui.js $H $SCM/in/master.xlsm $SCM/in/model.xlsx 2>&1 | q)"
echo "scm-file: $(timeout 300 node test/scm-file.js $H $SCM/v2/v2.xlsx 2>&1 | q)"
echo "bom: $(timeout 300 node test/bom-v2.js $H $SCM/v2/v2.xlsx 2>&1 | q)"
echo "scm-engine: $(timeout 300 node test/scm-engine.js $H $SCM/in/master.xlsm $SCM/in/model.xlsx 2>&1 | tail -1)"
echo "parity: $(timeout 400 node test/excel-parity.js $H 2>&1 | tail -1)"
echo DONE
