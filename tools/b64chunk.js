// tools/b64chunk.js — 把 nancy-shots 下的 .b64 按 30000 字符一段打印（远程查看截图拼图用）
//   node tools/b64chunk.js <name> <index>   → 打印第 index 段；index 省略时打印总段数
const fs = require('fs');
const s = fs.readFileSync(`C:\\Users\\pc\\nancy-shots\\${process.argv[2]}.b64`, 'utf8').replace(/\s+/g, '');
const N = Math.ceil(s.length / 30000);
if (process.argv[3] == null) console.log(N);
else { const c = s.slice(+process.argv[3] * 30000, (+process.argv[3] + 1) * 30000); process.stdout.write('#' + process.argv[3] + '/' + N + '#' + c + '\n' + '.'.repeat(Math.max(0, 30000 - c.length))); }   // 补齐到 30000 字，让工具只显示预览
