#!/bin/zsh
# jfp.sh SCRATCH FROM TO: programs that change Object.prototype, one process each: interpreter CLI against JIT CLI and Node
S=$1; D=$S/jfp; mkdir -p $D
one='S=$0; f=$1; n=$S/jfp/$f.js; node $S/jfz.mjs $f $n; grep -q "k === 25" $n || exit 0
g=$(perl -e "alarm 5; exec @ARGV" node $n 2>&1) || { echo skip; exit 0; }; a=$(perl -e "alarm 20; exec @ARGV" $S/tpcli $n 2>&1); b=$(perl -e "alarm 20; exec @ARGV" $S/tpd $n 2>&1)
[[ $a == $b ]] && echo jit-same || echo "JIT DIFFERS $f"; [[ $a == $g ]] && echo node-same || { grep -qE "hypot|sin\(|cos\(|tan\(|exp\(|log\(|pow|atan2|\*\*" $n && echo node-maths || echo "NODE DIFFERS $f"; }'
seq $2 $3 | nice xargs -P 4 -I{} zsh -c "$one" $S {} | sort | uniq -c
