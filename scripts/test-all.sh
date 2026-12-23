#!/bin/sh
# The whole end-to-end suite on both runtimes, in five parts side by side, each
# with its own port and its own throwaway archive. Build first.
#   npm run build && npm run build:server && sh scripts/test-all.sh
mkdir -p .wrangler/parts
part() { name=$1; port=$2; shift 2; TEST_PORT=$port node scripts/test-e2e.mjs "$@" > ".wrangler/parts/$name.log" 2>&1; echo $? > ".wrangler/parts/$name.exit"; }
part node 8861 --self-hosted &
part workers-main 8863 main &
part workers-1 8865 catalog copies embed exhibits &
part workers-2 8867 iiif images import bring owner &
part workers-3 8869 review starting tours transcripts rooms helpers maps &
wait
cd .wrangler/parts || exit 1
for name in node workers-main workers-1 workers-2 workers-3; do
	echo "$name: $(grep -h '^# pass' "$name.log" | awk '{n+=$3} END {print n+0}') passed, $(grep -h '^# fail' "$name.log" | awk '{n+=$3} END {print n+0}') failed, exit $(cat "$name.exit")"
	grep -E '^not ok' "$name.log"
done
! grep -qv '^0$' ./*.exit
